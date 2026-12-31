import { readdir } from "node:fs/promises";
import { join } from "node:path";

/**
 * A signed-in API client for the API tests. Talks to the running dev server
 * (inside the container: http://localhost:4000/api) with the session cookie
 * and CSRF header the browser would send.
 */
export const API_BASE = process.env.TEST_API_BASE_URL ?? "http://localhost:4000/api";

/** Seed accounts (prisma/seed.ts). */
export const ACCOUNTS = {
  admin: { email: "admin@eithm.edu.pk", password: "Admin@12345" },
  teacher: { email: "ayesha.khan@eithm.edu.pk", password: "Teacher@123" },
  student: { email: "ali.raza@eithm.edu.pk", password: "Student@123" },
} as const;

export interface ApiResponse<T = unknown> {
  status: number;
  body: { status: "success"; data: T } | { status: "error"; message: string; code?: string };
  /** `data` of a success body; throws on an error body. */
  data: T;
}

export class ApiSession {
  private cookie = "";

  async request<T = unknown>(method: string, path: string, body?: unknown): Promise<ApiResponse<T>> {
    const headers: Record<string, string> = { "X-Requested-With": "portal" };
    if (this.cookie) {
      headers.Cookie = this.cookie;
    }
    // fetch sets the multipart content type (with its boundary) itself.
    if (body !== undefined && !(body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
    }
    const response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
    });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) {
      this.cookie = setCookie.split(";")[0];
    }
    const text = await response.text();
    const parsed = text ? JSON.parse(text) : {};
    return {
      status: response.status,
      body: parsed,
      // Reads return their payload as-is; mutations wrap it as { status, data }.
      get data() {
        if (!response.ok || parsed.status === "error") {
          throw new Error(`${method} ${path} -> ${response.status}: ${parsed.message ?? text}`);
        }
        return (parsed.status === "success" ? parsed.data : parsed) as T;
      },
    };
  }

  /** A file response: its status, headers and bytes. */
  async file(path: string) {
    const response = await fetch(`${API_BASE}${path}`, { headers: { Cookie: this.cookie } });
    return { status: response.status, headers: response.headers, bytes: Buffer.from(await response.arrayBuffer()) };
  }

  get<T = unknown>(path: string) {
    return this.request<T>("GET", path);
  }
  post<T = unknown>(path: string, body?: unknown) {
    return this.request<T>("POST", path, body ?? {});
  }
  put<T = unknown>(path: string, body?: unknown) {
    return this.request<T>("PUT", path, body ?? {});
  }
  patch<T = unknown>(path: string, body?: unknown) {
    return this.request<T>("PATCH", path, body ?? {});
  }
  delete<T = unknown>(path: string) {
    return this.request<T>("DELETE", path);
  }

  async login(email: string, password: string) {
    const response = await this.post("/auth/login", { email, password });
    if (response.status !== 200) {
      throw new Error(`Login failed for ${email}: ${JSON.stringify(response.body)}`);
    }
    return this;
  }

  /** Signs in with an admin-issued temporary password and sets a new one, as a new user must first. */
  async firstLogin(email: string, temporaryPassword: string) {
    await this.login(email, temporaryPassword);
    const response = await this.post("/account/password", {
      currentPassword: temporaryPassword,
      newPassword: "Changed12345",
      confirmPassword: "Changed12345",
    });
    if (response.status !== 200) {
      throw new Error(`Password change failed for ${email}: ${JSON.stringify(response.body)}`);
    }
    return this;
  }
}

export function signIn(role: keyof typeof ACCOUNTS): Promise<ApiSession> {
  const { email, password } = ACCOUNTS[role];
  return new ApiSession().login(email, password);
}

/** A string unique to this test run, for names that must not collide. */
export function unique(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** A 1x1 PNG with `label` appended, so each image has its own bytes. */
export function png(label = ""): Buffer {
  const pixel = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  return Buffer.concat([Buffer.from(pixel, "base64"), Buffer.from(label)]);
}

export const upload = (bytes: Buffer | string, name: string, type: string) =>
  new File([typeof bytes === "string" ? bytes : new Uint8Array(bytes)], name, { type });

/** Fields and files as a multipart body; an array of files repeats its field. */
export function multipart(fields: Record<string, string | number | File | File[]>): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      form.append(name, typeof item === "number" ? String(item) : item);
    }
  }
  return form;
}

/** A new student's form with the two CNIC images every new student needs. */
export const withCnic = (fields: Record<string, string | number | File | File[]>) =>
  multipart({
    cnicFront: upload(png("front"), "front.png", "image/png"),
    cnicBack: upload(png("back"), "back.png", "image/png"),
    ...fields,
  });

/** A student's report of a bank payment, with its receipt. */
export const bankPayment = (amount: number, fields: Record<string, string | File> = {}) =>
  multipart({
    amount,
    reference: unique("TX"),
    receipt: upload(png("receipt"), "receipt.png", "image/png"),
    ...fields,
  });

/** Whether a stored upload with this (unique) file name is on disk; tests run in the server's container. */
export async function isStored(folder: string, fileName: string): Promise<boolean> {
  const names = await readdir(join(process.env.STORAGE_ROOT ?? "storage/uploads", folder)).catch(() => []);
  return names.some((name) => name.endsWith(fileName));
}

/** What every new program needs besides its name and code. */
export const PROGRAM_FIELDS = { type: "DIPLOMA", durationCount: 6, durationUnit: "MONTHS" } as const;
