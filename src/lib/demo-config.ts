import "server-only";

export interface DemoLoginCredentials {
  email: string;
  password: string;
}

export interface DemoPillboxConfig {
  href: string;
  shareToken: string;
  hint: string | null;
}

export function getDemoLoginCredentials(): DemoLoginCredentials | null {
  const email = process.env.DEMO_CLINIC_EMAIL?.trim() ?? "";
  const password = process.env.DEMO_CLINIC_PASSWORD?.trim() ?? "";

  if (!email || !password) {
    return null;
  }

  return { email, password };
}

export function getDemoPillboxConfig(): DemoPillboxConfig | null {
  const rawPath = process.env.DEMO_PILLBOX_PATH?.trim() ?? "";
  if (!rawPath) {
    return null;
  }

  let pathname = rawPath;
  if (/^https?:\/\//i.test(rawPath)) {
    try {
      pathname = new URL(rawPath).pathname;
    } catch {
      return null;
    }
  } else {
    pathname = rawPath.split("?")[0]?.split("#")[0] ?? "";
  }

  const normalized = pathname.replace(/^\/+|\/+$/g, "");
  if (!normalized) {
    return null;
  }

  let shareToken = "";
  if (normalized.startsWith("p/")) {
    shareToken = normalized.slice(2);
  } else if (!normalized.includes("/")) {
    shareToken = normalized;
  } else {
    return null;
  }

  if (shareToken.length < 8 || !/^[A-Za-z0-9_-]+$/.test(shareToken)) {
    return null;
  }

  const rawHint = process.env.DEMO_PILLBOX_HINT?.trim() ?? "";
  const digits = rawHint.replace(/\D/g, "");
  const hint = digits.length === 4 ? digits : rawHint || null;

  return {
    href: `/p/${encodeURIComponent(shareToken)}`,
    shareToken,
    hint,
  };
}
