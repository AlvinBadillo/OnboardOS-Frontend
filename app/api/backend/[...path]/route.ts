import { NextRequest } from 'next/server';

const BACKEND_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080';

export const dynamic = 'force-dynamic';

type RouteContext = {
  params: Promise<{
    path: string[];
  }>;
};

async function proxyRequest(request: NextRequest, context: RouteContext) {
  const { path: segments } = await context.params;
  const path = segments?.join('/') || '';
  const upstreamUrl = new URL(
    `${BACKEND_BASE_URL.replace(/\/$/, '')}/${path}`,
  );
  upstreamUrl.search = request.nextUrl.search;

  const headers = new Headers();
  const contentType = request.headers.get('content-type');
  const userId = request.headers.get('x-user-id');

  if (contentType) headers.set('content-type', contentType);
  if (userId) headers.set('x-user-id', userId);

  const init: RequestInit = {
    method: request.method,
    headers,
    cache: 'no-store',
  };

  if (!['GET', 'HEAD'].includes(request.method)) {
    init.body = await request.arrayBuffer();
  }

  const upstream = await fetch(upstreamUrl.toString(), init);
  const body = await upstream.arrayBuffer();

  const responseHeaders = new Headers();
  const upstreamContentType = upstream.headers.get('content-type');
  const upstreamContentDisposition = upstream.headers.get('content-disposition');
  if (upstreamContentType) {
    responseHeaders.set('content-type', upstreamContentType);
  }
  if (upstreamContentDisposition) {
    responseHeaders.set('content-disposition', upstreamContentDisposition);
  }

  return new Response(body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

export async function GET(request: NextRequest, context: RouteContext) {
  return proxyRequest(request, context);
}

export async function POST(request: NextRequest, context: RouteContext) {
  return proxyRequest(request, context);
}

export async function PUT(request: NextRequest, context: RouteContext) {
  return proxyRequest(request, context);
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  return proxyRequest(request, context);
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  return proxyRequest(request, context);
}
