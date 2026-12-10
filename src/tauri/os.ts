// `os` for the web build: only what Settings shows (system info line)
const ua = navigator.userAgent;
export const platform = () => process.platform;
export const arch = () => (/(x64|Win64|x86_64|amd64)/i.test(ua) ? 'x64' : 'arm64');
export const release = () => ua.match(/Windows NT ([\d.]+)/)?.[1] ?? '';
export const type = () => (process.platform === 'win32' ? 'Windows_NT' : process.platform);
