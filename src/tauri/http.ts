/**
 * Network for the interface, done in Rust:
 *  - every axios request (and cross-site fetch) goes to `http_request`
 *  - the player loads videos and subtitles through the Rust proxy
 * Imported first in index.tsx, before any module creates an axios instance.
 */
import axios, { AxiosError, AxiosHeaders, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { invoke } from '@tauri-apps/api/core';

type RustResponse = {
  status: number;
  statusText: string;
  url: string;
  headers: [string, string][];
  bytes: Uint8Array;
};

const toBytes = async (body: unknown, headers: Headers): Promise<number[] | undefined> => {
  if (body === undefined || body === null) return undefined;
  if (typeof body === 'string') return Array.from(new TextEncoder().encode(body));
  // URLSearchParams, FormData, Blob, ArrayBuffer...: let the browser encode it
  const encoded = new Response(body as BodyInit);
  const type = encoded.headers.get('content-type');
  if (type && !headers.has('content-type')) headers.set('content-type', type);
  return Array.from(new Uint8Array(await encoded.arrayBuffer()));
};

export const rustFetch = async (
  url: string,
  init: { method?: string; headers?: HeadersInit; body?: unknown; timeout?: number },
): Promise<RustResponse> => {
  // Headers (unlike Request) keeps Referer, Origin and Cookie
  const headers = new Headers(init.headers);
  const body = await toBytes(init.body, headers);
  const raw = await invoke<ArrayBuffer>('http_request', {
    request: {
      url,
      method: init.method ?? 'GET',
      headers: [...headers.entries()],
      body,
      timeoutMs: init.timeout ?? null,
    },
  });
  const bytes = new Uint8Array(raw);
  const split = bytes.indexOf(10); // first line: JSON metadata
  const meta = JSON.parse(new TextDecoder().decode(bytes.subarray(0, split)));
  return { ...meta, bytes: bytes.subarray(split + 1) };
};

const rustAdapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
  let result: RustResponse;
  try {
    result = await rustFetch(axios.getUri(config), {
      method: config.method,
      headers: AxiosHeaders.from(config.headers).toJSON(true) as Record<string, string>,
      body: config.data,
      timeout: config.timeout,
    });
  } catch (error) {
    const message = String(error);
    const code = /timed? ?out/i.test(message) ? AxiosError.ECONNABORTED : AxiosError.ERR_NETWORK;
    throw new AxiosError(message, code, config);
  }

  const { responseType } = config;
  const buffer = result.bytes.slice().buffer;
  const response: AxiosResponse = {
    data:
      responseType === 'arraybuffer'
        ? buffer
        : responseType === 'blob'
          ? new Blob([buffer])
          : new TextDecoder().decode(result.bytes),
    status: result.status,
    statusText: result.statusText,
    headers: AxiosHeaders.from(Object.fromEntries(result.headers)),
    config,
    // extractors read the final URL after redirects from here
    request: { responseURL: result.url },
  };

  const validate = config.validateStatus;
  if (!validate || validate(result.status)) return response;
  throw new AxiosError(
    `Request failed with status code ${result.status}`,
    result.status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST,
    config,
    response.request,
    response,
  );
};

axios.defaults.adapter = rustAdapter;

// fetch() to other sites (a few provider libraries use it); the app's own
// requests (Tauri IPC, dev server) keep the browser fetch
/** the webview's own fetch: for public CORS APIs that refuse the Rust client */
export const browserFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
  if (!/^https?:$/.test(url.protocol) || url.hostname.endsWith('localhost') || url.origin === window.location.origin)
    return browserFetch(input, init);

  const result = await rustFetch(url.href, {
    method: init?.method ?? (input instanceof Request ? input.method : 'GET'),
    headers: init?.headers ?? (input instanceof Request ? input.headers : undefined),
    body: init?.body ?? undefined,
  });
  const response = new Response(result.status === 204 || result.status === 304 ? null : result.bytes, {
    status: result.status,
    statusText: result.statusText,
    headers: result.headers,
  });
  Object.defineProperty(response, 'url', { value: result.url });
  return response;
};

/* Video proxy */

let proxyBase: string | null = null;
invoke<string>('proxy_base')
  .then((base) => {
    proxyBase = base;
  })
  .catch(console.error);

/** URL of a video, HLS file or subtitle through the Rust proxy */
export const proxify = (url: string, referer?: string): string => {
  // shortcut: before the proxy answers (first ms of startup) videos load direct
  if (!proxyBase || !/^https?:/.test(url) || url.startsWith(proxyBase)) return url;
  const params = new URLSearchParams({ url });
  if (referer) params.set('referer', referer);
  return `${proxyBase}?${params}`;
};

/** Referer a source asked for (providers return it as a header) */
export const refererOf = (headers?: Record<string, string>) =>
  headers?.Referer ?? headers?.referer ?? undefined;

// development only: lets the network layer be tested from the devtools
if (process.env.NODE_ENV === 'development') {
  (window as any).akuseAxios = axios;
  import('../modules/providers/api').then((api) => ((window as any).akuseProviders = api));
}
