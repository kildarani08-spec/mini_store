const API_URL = import.meta.env.VITE_API_URL;

// ---------- Error type ----------
export class ApiError extends Error {
  status: number;
  data: any;

  constructor(status: number, data: any) {
    let message = "Something went wrong";
    if (data !== null && typeof data === "object" && typeof data.message === "string") {
      message = data.message;
    }
    super(message);
    this.status = status;
    this.data = data;
  }
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
};

// ---------- Refresh (only ONE at a time, even if 5 requests get 401 together) ----------
let refreshPromise: Promise<boolean> | null = null;

function refreshSession() {
  if (refreshPromise === null) {
    refreshPromise = fetch(API_URL + "/auth/refresh", { method: "POST", credentials: "include" })
      .then(function (response) {
        if (response.ok === false) {
          window.dispatchEvent(new Event("auth:expired")); // tell AuthContext → logged out
        }
        return response.ok;
      })
      .catch(function () {
        return false;
      })
      .finally(function () {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

// Don't refresh-and-retry for these
function canRetry(path: string) {
  if (path.startsWith("/auth/login")) {
    return false;
  }
  if (path.startsWith("/auth/register")) {
    return false;
  }
  if (path.startsWith("/auth/refresh")) {
    return false;
  }
  if (path.startsWith("/auth/logout")) {
    return false;
  }
  return true;
}

// ---------- One fetch ----------
function sendOnce(path: string, options: RequestOptions) {
  const headers: Record<string, string> = {};
  if (options.headers !== undefined) {
    const keys = Object.keys(options.headers);
    for (let i = 0; i < keys.length; i++) {
      headers[keys[i]] = options.headers[keys[i]];
    }
  }

  let body: string | undefined = undefined;
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  let method = "GET";
  if (options.method !== undefined) {
    method = options.method;
  }

  return fetch(API_URL + path, {
    method: method,
    headers: headers,
    body: body,
    credentials: "include", // send cookies
    signal: options.signal
  });
}

// Read JSON safely (empty body or plain text won't crash)
async function readBody(response: Response) {
  const text = await response.text();
  if (text === "") {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    return text;
  }
}

// ---------- REST requests ----------
export async function apiRequest(path: string, options?: RequestOptions) {
  let opts: RequestOptions = {};
  if (options !== undefined) {
    opts = options;
  }

  let response = await sendOnce(path, opts);

  // Access token expired → refresh once → retry once
  if (response.status === 401 && canRetry(path)) {
    await refreshSession();
    response = await sendOnce(path, opts);
  }

  const data = await readBody(response);
  if (response.ok === false) {
    throw new ApiError(response.status, data);
  }
  return data;
}

// ---------- GraphQL requests (product page) ----------
// Partial data is OK: if reviews fail but product loads, we still show the product
export async function graphqlRequest(query: string, variables?: Record<string, unknown>, signal?: AbortSignal) {
  const response = await fetch(API_URL + "/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: query, variables: variables }),
    credentials: "include",
    signal: signal
  });

  const json = await readBody(response);

  if (json === null || typeof json !== "object") {
    throw new ApiError(response.status, json);
  }
  if (json.errors !== undefined) {
    console.log("GraphQL errors:", json.errors);
  }
  if (json.data === undefined || json.data === null) {
    throw new ApiError(response.status, json);
  }
  return json.data;
}
// ---------- File upload (multipart/form-data) ----------
// Don't set Content-Type: the browser adds it with the "boundary" itself
export async function apiUpload(path: string, formData: FormData) {
  function sendForm() {
    return fetch(API_URL + path, { method: "POST", body: formData, credentials: "include" });
  }

  let response = await sendForm();
  if (response.status === 401) {
    await refreshSession();          // access token expired → refresh → retry once
    response = await sendForm();
  }

  const data = await readBody(response);
  if (response.ok === false) {
    throw new ApiError(response.status, data);
  }
  return data;
}