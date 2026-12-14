import { healthResponse, handleProxy } from "../../proxy-fetch.mjs";

export default async function handler(request) {
  let url = new URL(request.url);
  if (url.pathname === "/__lunar/health") return healthResponse();
  return handleProxy(request, { proxyPath: "/api/proxy" });
}

export const config = {
  path: ["/api/proxy", "/__lunar/health"],
};
