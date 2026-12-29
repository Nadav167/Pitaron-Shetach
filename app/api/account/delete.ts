import { handleAccountDelete } from "../../backend/controllers/accountDelete";

/** Vercel serverless function: POST /api/account/delete. Routing only. */
export function POST(request: Request): Promise<Response> {
  return handleAccountDelete(request);
}
