import { records } from "../../search/records";

export const prerender = true;
export const GET = () => new Response(JSON.stringify(records), { headers: { "Content-Type": "application/json" } });
