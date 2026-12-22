import { NextResponse, type NextRequest } from 'next/server';
import { validAdminAuthorization } from './server/admin';

export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === '/api/shopify/webhooks') {
    return NextResponse.next();
  }

  if (!process.env.ADMIN_PASSWORD) {
    return new NextResponse('Set ADMIN_PASSWORD to open the sync console.', {
      status: 503,
    });
  }

  if (validAdminAuthorization(request.headers.get('authorization'))) {
    return NextResponse.next();
  }

  return new NextResponse('Sign in to the sync console.', {
    status: 401,
    headers: {
      'WWW-Authenticate': 'Basic realm="Sync Console", charset="UTF-8"',
      'Cache-Control': 'no-store',
    },
  });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
