import { revalidatePath } from 'next/cache'
import { NextRequest, NextResponse } from 'next/server'
import { segredoRevalidate } from '@/lib/revalidate'

// POST /revalidate: atualiza a home imediatamente.
// Chamado pelos hooks do Payload após qualquer save no admin.
export async function POST(req: NextRequest) {
  const secret = req.headers.get('x-revalidate-secret')
  const esperado = segredoRevalidate()
  if (!esperado || secret !== esperado) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  revalidatePath('/', 'layout')
  return NextResponse.json({ revalidated: true, now: Date.now() })
}
