import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getClinicSessionContext } from "@/lib/db-server";
import { appendAuditLog, hashSha256 } from "@/lib/security/crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasServiceRoleKey } from "@/lib/supabase/config";
import {
  PRESCRIPTION_PUBLIC_COLUMNS,
  type ActiveIngredient,
  type ApiKeyRow,
  type Clinic,
  type Drug,
  type DrugIngredient,
  type Patient,
  type Prescription,
  type PrescriptionItem,
} from "@/lib/types";

function extractRawApiKey(request: Request): string | null {
  const headerKey = request.headers.get("x-api-key")?.trim();
  if (headerKey) return headerKey;

  const authHeader = request.headers.get("authorization")?.trim();
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  const rawKey = extractRawApiKey(request);
  let db: SupabaseClient;
  let clinicId: string;
  let actorLabel: string;
  let apiKeyName = "clinic_session";

  if (rawKey && rawKey.startsWith("agx_live_")) {
    if (!hasServiceRoleKey()) {
      return NextResponse.json(
        {
          resourceType: "OperationOutcome",
          issue: [
            {
              severity: "error",
              code: "processing",
              diagnostics:
                "Máy chủ chưa cấu hình SUPABASE_SERVICE_ROLE_KEY để đối chiếu API key bên ngoài. Vui lòng đăng nhập phiên bác sĩ để xuất FHIR.",
            },
          ],
        },
        { status: 503 },
      );
    }

    const admin = createAdminClient();
    const keyHash = hashSha256(rawKey);
    const { data: apiKeyRow, error: keyErr } = await admin
      .from("api_keys")
      .select("id, clinic_id, name, key_prefix, is_active")
      .eq("key_hash", keyHash)
      .eq("is_active", true)
      .maybeSingle<
        Pick<ApiKeyRow, "id" | "clinic_id" | "name" | "key_prefix" | "is_active">
      >();

    if (keyErr || !apiKeyRow) {
      return NextResponse.json(
        {
          resourceType: "OperationOutcome",
          issue: [
            {
              severity: "error",
              code: "security",
              diagnostics: "API key không hợp lệ hoặc đã bị thu hồi.",
            },
          ],
        },
        { status: 401 },
      );
    }

    await admin
      .from("api_keys")
      .update({ last_used_at: new Date().toISOString() })
      .eq("id", apiKeyRow.id);

    db = admin;
    clinicId = apiKeyRow.clinic_id;
    actorLabel = `api_key:${apiKeyRow.key_prefix}`;
    apiKeyName = apiKeyRow.name;
  } else {
    const sessionCtx = await getClinicSessionContext();
    if (!sessionCtx || sessionCtx.dbError) {
      return NextResponse.json(
        {
          resourceType: "OperationOutcome",
          issue: [
            {
              severity: "error",
              code: "security",
              diagnostics:
                "Cần đăng nhập phiên phòng khám hoặc gửi header Authorization: Bearer agx_live_... hợp lệ.",
            },
          ],
        },
        { status: 401 },
      );
    }
    db = sessionCtx.db;
    clinicId = sessionCtx.clinic.id;
    actorLabel = sessionCtx.userEmail;
  }

  const { code } = await context.params;
  const normalizedCode = decodeURIComponent(code).trim();

  const { data: prescription, error: rxErr } = await db
    .from("prescriptions")
    .select(PRESCRIPTION_PUBLIC_COLUMNS)
    .eq("clinic_id", clinicId)
    .eq("code", normalizedCode)
    .maybeSingle<Prescription>();

  if (rxErr || !prescription) {
    return NextResponse.json(
      {
        resourceType: "OperationOutcome",
        issue: [
          {
            severity: "error",
            code: "not-found",
            diagnostics: `Không tìm thấy đơn thuốc mã ${normalizedCode} thuộc cơ sở hiện tại.`,
          },
        ],
      },
      { status: 404 },
    );
  }

  const nowIso = new Date().toISOString();

  const [clinicRes, patientRes, itemsRes] = await Promise.all([
    db
      .from("clinics")
      .select("id, name, address, phone")
      .eq("id", prescription.clinic_id)
      .maybeSingle<Pick<Clinic, "id" | "name" | "address" | "phone">>(),
    db
      .from("patients")
      .select("id, full_name, birth_year, weight_kg, phone, allergies")
      .eq("id", prescription.patient_id)
      .maybeSingle<
        Pick<Patient, "id" | "full_name" | "birth_year" | "weight_kg" | "phone" | "allergies">
      >(),
    db
      .from("prescription_items")
      .select(
        "id, prescription_id, drug_id, quantity, dose_units_per_take, doses_per_day, days_supply, unit_price, allocated_batches",
      )
      .eq("prescription_id", prescription.id),
  ]);

  const items = (itemsRes.data ?? []) as PrescriptionItem[];
  const drugIds = Array.from(new Set(items.map((i) => i.drug_id)));

  let drugs: Drug[] = [];
  let drugIngredients: DrugIngredient[] = [];
  let ingredients: ActiveIngredient[] = [];

  if (drugIds.length > 0) {
    const [drugsRes, diRes, ingRes] = await Promise.all([
      db
        .from("drugs")
        .select(
          "id, clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global, created_at",
        )
        .in("id", drugIds),
      db
        .from("drug_ingredients")
        .select("drug_id, ingredient_id, amount_mg")
        .in("drug_id", drugIds),
      db
        .from("active_ingredients")
        .select("id, code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note"),
    ]);
    drugs = (drugsRes.data ?? []) as Drug[];
    drugIngredients = (diRes.data ?? []) as DrugIngredient[];
    ingredients = (ingRes.data ?? []) as ActiveIngredient[];
  }

  const drugMap = new Map(drugs.map((d) => [d.id, d]));
  const ingMap = new Map(ingredients.map((i) => [i.id, i]));

  const clinic = clinicRes.data;
  const patient = patientRes.data;

  const organizationResource = {
    resourceType: "Organization",
    id: prescription.clinic_id,
    name: clinic?.name ?? "AegisRx Clinic",
    telecom: clinic?.phone ? [{ system: "phone", value: clinic.phone }] : [],
    address: clinic?.address ? [{ text: clinic.address }] : [],
  };

  const patientResource = {
    resourceType: "Patient",
    id: prescription.patient_id,
    name: [{ text: patient?.full_name ?? "Unknown Patient" }],
    birthDate: patient?.birth_year ? `${patient.birth_year}` : undefined,
    telecom: patient?.phone ? [{ system: "phone", value: patient.phone }] : [],
    extension: [
      ...(patient?.weight_kg
        ? [
            {
              url: "urn:aegisrx:fhir:extension:patient-weight-kg",
              valueQuantity: { value: Number(patient.weight_kg), unit: "kg" },
            },
          ]
        : []),
      ...(patient?.allergies && patient.allergies.length > 0
        ? [
            {
              url: "urn:aegisrx:fhir:extension:declared-allergies",
              valueString: patient.allergies.join(", "),
            },
          ]
        : []),
    ],
  };

  const medicationRequests = items.map((item) => {
    const drug = drugMap.get(item.drug_id);
    const comps = drugIngredients
      .filter((di) => di.drug_id === item.drug_id)
      .map((di) => {
        const ing = ingMap.get(di.ingredient_id);
        return {
          code: ing?.code ?? "UNKNOWN",
          display: ing?.name ?? "Unknown",
          strength_mg: Number(di.amount_mg),
        };
      });

    return {
      resourceType: "MedicationRequest",
      id: item.id,
      status: prescription.status === "DISPENSED" ? "completed" : "active",
      intent: "order",
      groupIdentifier: {
        system: "urn:aegisrx:fhir:prescriptions",
        value: prescription.code,
      },
      subject: {
        reference: `Patient/${prescription.patient_id}`,
        display: patient?.full_name ?? "Patient",
      },
      requester: {
        reference: `Organization/${prescription.clinic_id}`,
        display: clinic?.name ?? "AegisRx Clinic",
      },
      authoredOn: prescription.created_at,
      medicationCodeableConcept: {
        coding: [
          {
            system: "urn:aegisrx:fhir:drugs",
            code: drug?.code ?? item.drug_id,
            display: drug?.brand_name ?? "Medication",
          },
        ],
        text: drug?.brand_name ?? "Medication",
      },
      reasonCode: prescription.diagnosis_note
        ? [{ text: prescription.diagnosis_note }]
        : [],
      dosageInstruction: [
        {
          text: `${item.dose_units_per_take} ${drug?.unit ?? "viên"}/lần × ${item.doses_per_day} lần/ngày × ${item.days_supply} ngày (${drug?.meal_timing ?? "AFTER_MEAL"})`,
          timing: {
            repeat: {
              frequency: item.doses_per_day,
              period: 1,
              periodUnit: "d",
            },
          },
          doseAndRate: [
            {
              doseQuantity: {
                value: Number(item.dose_units_per_take),
                unit: drug?.unit ?? "viên",
              },
            },
          ],
        },
      ],
      dispenseRequest: {
        quantity: {
          value: item.quantity,
          unit: drug?.unit ?? "viên",
        },
        expectedSupplyDuration: {
          value: item.days_supply,
          unit: "days",
          system: "urn:oid:2.16.840.1.113883.6.8",
          code: "d",
        },
      },
      extension: [
        {
          url: "urn:aegisrx:fhir:extension:safety-status",
          valueCode: prescription.safety_status,
        },
        ...(prescription.override_reason
          ? [
              {
                url: "urn:aegisrx:fhir:extension:override-reason",
                valueString: prescription.override_reason,
              },
            ]
          : []),
        {
          url: "urn:aegisrx:fhir:extension:active-ingredients",
          valueString: JSON.stringify(comps),
        },
        {
          url: "urn:aegisrx:fhir:extension:fefo-allocated-batches",
          valueString: JSON.stringify(item.allocated_batches ?? []),
        },
      ],
    };
  });

  const medicationResources = drugs.map((drug) => {
    const comps = drugIngredients
      .filter((di) => di.drug_id === drug.id)
      .map((di) => {
        const ing = ingMap.get(di.ingredient_id);
        return {
          itemCodeableConcept: {
            coding: [
              {
                system: "urn:aegisrx:fhir:active-ingredients",
                code: ing?.code ?? di.ingredient_id,
                display: ing?.name ?? "Active Ingredient",
              },
            ],
          },
          strength: {
            numerator: {
              value: Number(di.amount_mg),
              unit: "mg",
              system: "http://unitsofmeasure.org",
              code: "mg",
            },
            denominator: {
              value: 1,
              unit: drug.unit,
            },
          },
        };
      });

    return {
      resourceType: "Medication",
      id: drug.id,
      code: {
        coding: [
          {
            system: "urn:aegisrx:fhir:drugs",
            code: drug.code,
            display: drug.brand_name,
          },
        ],
        text: drug.brand_name,
      },
      form: drug.dosage_form ? { text: drug.dosage_form } : undefined,
      ingredient: comps,
    };
  });

  const rawReport =
    prescription.safety_report && typeof prescription.safety_report === "object"
      ? (prescription.safety_report as {
          alerts?: Array<{
            id?: string;
            type?: string;
            severity?: string;
            title?: string;
            description?: string;
            clinical_advice?: string;
          }>;
        })
      : null;

  const detectedIssueResources = (rawReport?.alerts ?? []).map((alert, idx) => ({
    resourceType: "DetectedIssue",
    id: `${prescription.id}-issue-${idx + 1}`,
    status: prescription.override_reason ? "mitigated" : "final",
    code: {
      coding: [
        {
          system: "urn:aegisrx:fhir:safety-alert-type",
          code: alert.type ?? "CLINICAL_ALERT",
          display: alert.title ?? "Cảnh báo an toàn thuốc",
        },
      ],
      text: alert.title ?? "Cảnh báo an toàn thuốc",
    },
    severity:
      alert.severity === "CRITICAL"
        ? "high"
        : alert.severity === "WARNING"
          ? "moderate"
          : "low",
    patient: {
      reference: `Patient/${prescription.patient_id}`,
      display: patient?.full_name ?? "Patient",
    },
    detail: alert.description ?? undefined,
    mitigation: alert.clinical_advice
      ? [
          {
            action: { text: alert.clinical_advice },
            date: prescription.dispensed_at ?? prescription.created_at,
          },
        ]
      : undefined,
  }));

  // Chuẩn hóa mã định danh Đơn thuốc Quốc gia 14 ký tự (Thông tư 26/2025/TT-BYT: xxxxx yyyyyyy-c)
  const nationalRxId = `79045${hashSha256(prescription.id).slice(0, 7).toUpperCase()}-C`;

  const fhirBundle = {
    resourceType: "Bundle",
    id: `aegisrx-${prescription.code}`,
    meta: {
      profile: ["http://hl7.org.vn/fhir/StructureDefinition/vn-core-prescription-bundle"],
    },
    type: "collection",
    timestamp: nowIso,
    identifier: {
      system: "https://donthuocquocgia.vn/fhir/NamingSystem/national-prescription-id",
      value: nationalRxId,
    },
    entry: [
      {
        fullUrl: `urn:uuid:${organizationResource.id}`,
        resource: organizationResource,
      },
      {
        fullUrl: `urn:uuid:${patientResource.id}`,
        resource: patientResource,
      },
      ...medicationResources.map((med) => ({
        fullUrl: `urn:uuid:${med.id}`,
        resource: med,
      })),
      ...medicationRequests.map((mr) => ({
        fullUrl: `urn:uuid:${mr.id}`,
        resource: mr,
      })),
      ...detectedIssueResources.map((issue) => ({
        fullUrl: `urn:uuid:${issue.id}`,
        resource: issue,
      })),
    ],
  };

  try {
    await appendAuditLog(
      clinicId,
      actorLabel,
      "FHIR_BUNDLE_EXPORTED",
      "prescriptions",
      prescription.id,
      {
        code: prescription.code,
        national_rx_id: nationalRxId,
        auth_channel: apiKeyName,
      },
    );
  } catch {
    // ignore
  }

  return new NextResponse(JSON.stringify(fhirBundle, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/fhir+json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}