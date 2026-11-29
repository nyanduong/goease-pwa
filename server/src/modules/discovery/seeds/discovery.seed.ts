import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Pool } from 'pg';
import {
  catalogWriteSchema,
  publicUrlSchema,
  type SourceEvidenceWrite,
} from '@goease/contracts';
import { createDatabasePool } from '../../../infrastructure/database.js';
import { DiscoveryRepository } from '../repositories/discovery.repository.js';
import { requireEvidence } from '../rules/discovery.rules.js';

const seedSchema = z.array(
  z.strictObject({
    wikidataId: z.string().regex(/^Q\d+$/),
    revision: z.number().int().positive(),
    checkedAt: z.iso.datetime(),
    item: catalogWriteSchema,
    media: z
      .strictObject({
        url: publicUrlSchema,
        alt: z.string().min(1),
        attribution: z.string().min(1),
        license: z.enum(['Public domain', 'CC BY-SA 3.0', 'CC BY-SA 2.0']),
        licenseUrl: publicUrlSchema,
        sourceUrl: publicUrlSchema,
      })
      .nullable(),
  }),
);
function seedId(entity: string) {
  const bytes = createHash('sha1')
    .update(Buffer.from('57bacb704fcc4ea6b75cdd81c4cfe52c', 'hex'))
    .update(entity)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
export async function seedDiscovery(pool: Pool) {
  const entries = seedSchema.parse(
    JSON.parse(
      await readFile(
        new URL('../../../../seed/discovery-can-tho.json', import.meta.url),
        'utf8',
      ),
    ),
  );
  return new DiscoveryRepository(pool).transaction(async (repo) => {
    await repo.lockSeed();
    let created = 0,
      skipped = 0;
    for (const entry of entries) {
      const id = seedId(entry.wikidataId);
      if ((await repo.get(id)) || (await repo.findSlug(entry.item.slug))) {
        skipped++;
        continue;
      }
      const contentSource = randomUUID(),
        mediaSource = randomUUID();
      await repo.write(id, entry.item, true);
      const sources: { id: string; data: SourceEvidenceWrite }[] = [
        {
          id: contentSource,
          data: {
            version: 1,
            label: `Wikidata ${entry.wikidataId}, revision ${entry.revision}`,
            url: `https://www.wikidata.org/w/index.php?title=${entry.wikidataId}&oldid=${entry.revision}`,
            rights: 'permitted',
            rightsBasis:
              'Structured data: CC0 1.0; https://www.wikidata.org/wiki/Wikidata:Licensing . Descriptions in GoEase are original summaries.',
            observedAt: entry.checkedAt,
            scopes: entry.item.location ? ['content', 'location'] : ['content'],
            outcome: 'pending',
            reviewNote: null,
          },
        },
      ];
      if (entry.media)
        sources.push({
          id: mediaSource,
          data: {
            version: 1,
            label: `Ảnh ${entry.item.title}`,
            url: entry.media.sourceUrl,
            rights: 'permitted',
            rightsBasis: `${entry.media.license}; ${entry.media.licenseUrl}; attribution: ${entry.media.attribution}. Image remains under its source license.`,
            observedAt: entry.checkedAt,
            scopes: ['media'],
            outcome: 'pending',
            reviewNote: null,
          },
        });
      for (const source of sources)
        await repo.source(id, source.id, source.data, 1, true);
      if (entry.media) {
        const { sourceUrl: _, ...image } = entry.media;
        void _;
        await repo.write(
          id,
          { ...entry.item, images: [{ ...image, sourceId: mediaSource }] },
          false,
        );
      }
      const current = (await repo.get(id))!;
      for (const source of sources)
        await repo.source(
          id,
          source.id,
          {
            ...source.data,
            outcome: 'confirmed',
            reviewNote:
              'Đối chiếu dữ liệu nguồn mở và metadata quyền sử dụng khi chuẩn bị seed M1. Chỉ xác nhận các trường đã ghi; không xác minh tại chỗ, giá, giờ hay hoạt động thương mại.',
          },
          current.contentRevision,
          false,
        );
      requireEvidence((await repo.get(id))!);
      await repo.transition(id, 'verified');
      await repo.transition(id, 'published');
      await repo.audit(
        id,
        { id: null, requestId: randomUUID() },
        'seeded',
        `M1 source review ${entry.checkedAt}; ${entry.wikidataId}@${entry.revision}. Basic open-data facts only; no on-site or commercial verification.`,
      );
      created++;
    }
    return { created, skipped };
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = process.env.GOEASE_DATABASE_URL;
  if (
    !url ||
    process.env.NODE_ENV === 'production' ||
    !['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname)
  )
    throw new Error(
      'Discovery seed is local-only; set a local GOEASE_DATABASE_URL.',
    );
  const pool = createDatabasePool(url);
  try {
    console.log(await seedDiscovery(pool));
  } finally {
    await pool.end();
  }
}
