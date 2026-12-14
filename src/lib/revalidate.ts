/**
 * Hook reutilizável para revalidar o site após qualquer save no admin.
 * Usado em collections e globals via afterChange / afterDelete.
 */
// a senha vem do ambiente (REVALIDATE_SECRET, ou a do Payload se ela não existir); o repositório é
// público, então não há senha reserva escrita no código
export const segredoRevalidate = () => process.env.REVALIDATE_SECRET || process.env.PAYLOAD_SECRET || ''

export async function revalidateSite() {
  const segredo = segredoRevalidate()
  if (!segredo) return
  try {
    const url = `${process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000'}/revalidate`
    await fetch(url, {
      method: 'POST',
      headers: {
        'x-revalidate-secret': segredo,
      },
    })
  } catch {
    // Falha silenciosa: não impede o save no admin
  }
}

// Atalho para os hooks das collections de conteúdo
export const revalidateHooks = {
  afterChange: [() => revalidateSite()],
  afterDelete: [() => revalidateSite()],
}
