import { createFileRoute } from '@tanstack/react-router'
import { createHash, timingSafeEqual } from 'crypto'

// Daily check of post links (stage 2b): re-reads each original, retries missing details, marks removed originals and
// deletes their covers. Protected like cache-social-thumbnail: the caller must send the pipeline key.
const MAX_ITEMS = 50

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function keyMatches(provided: string, expected: string): boolean {
  const a = createHash('sha256').update(provided).digest()
  const b = createHash('sha256').update(expected).digest()
  return timingSafeEqual(a, b)
}

export const Route = createFileRoute('/api/public/check-post-links')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const pipelineKey = process.env['SKINTEA_PIPELINE_KEY']
        const providedKey = request.headers.get('x-skintea-pipeline-key')
        if (!pipelineKey || !providedKey || !keyMatches(providedKey, pipelineKey)) {
          return json({ error: 'Unauthorized' }, 401)
        }
        let limit = MAX_ITEMS
        try {
          const body = (await request.json()) as { limit?: unknown } | null
          const requested = Number(body?.limit)
          if (Number.isFinite(requested)) limit = Math.max(1, Math.min(MAX_ITEMS, Math.floor(requested)))
        } catch {
          // Body is optional.
        }
        const { checkPostLinks } = await import('@/lib/postLinkMeta.server')
        return json(await checkPostLinks(limit))
      },
    },
  },
})
