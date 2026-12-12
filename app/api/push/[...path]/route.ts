import { getCloudflareContext } from '@opennextjs/cloudflare';
import worker from '@/deploy/worker';

async function handle(request: Request): Promise<Response> {
  const { env } = getCloudflareContext();
  return worker.fetch(request, env as any);
}

export async function GET(request: Request): Promise<Response> {
  return handle(request);
}

export async function POST(request: Request): Promise<Response> {
  return handle(request);
}

export async function PUT(request: Request): Promise<Response> {
  return handle(request);
}
