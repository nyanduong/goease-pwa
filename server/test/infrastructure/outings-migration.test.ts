import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout } from 'node:timers/promises';
import { test } from 'node:test';
import type { Pool, PoolClient } from 'pg';
import { migrate } from '../../src/infrastructure/migrate.js';
import { testDatabase } from '../helpers/test-database.js';

const previousMigrations = [
  '001_identity.sql',
  '002_customer_account.sql',
  '003_discovery.sql',
];

async function transaction<T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function addAccount(pool: Pool) {
  const id = randomUUID();
  await pool.query(
    'INSERT INTO user_account(id,email,password_hash,display_name) VALUES($1,$2,$3,$4)',
    [
      id,
      `outing-migration-${id}@example.test`,
      'test-only-hash',
      'TEST FIXTURE',
    ],
  );
  return id;
}

async function addCatalog(pool: Pool, count = 1) {
  return transaction(pool, async (client) => {
    const ids: string[] = [];
    for (let index = 0; index < count; index++) {
      const id = randomUUID();
      await client.query(
        `INSERT INTO catalog_item(id,kind,slug,title,summary,description,area_code,price_status,schedule_status)
         VALUES($1,'place',$2,'TEST FIXTURE outing migration','Synthetic migration fixture','Only stored in an isolated test schema','can-tho','unknown','unknown')`,
        [id, `test-outing-migration-${id}`],
      );
      await client.query('INSERT INTO place(catalog_item_id) VALUES($1)', [id]);
      await client.query('INSERT INTO catalog_category VALUES($1,$2)', [
        id,
        'song-nuoc',
      ]);
      ids.push(id);
    }
    return ids;
  });
}

async function addOuting(pool: Pool, ownerId: string) {
  const id = randomUUID();
  await pool.query(
    "INSERT INTO outing(id,owner_id,creation_key,creation_hash,title,status) VALUES($1,$2,$3,$4,'TEST FIXTURE outing','draft')",
    [id, ownerId, randomUUID(), 'a'.repeat(64)],
  );
  return id;
}

test(
  '004 through 007 preserve Identity, Discovery, snapshot receipts and the applied migration ledger',
  { skip: !process.env.GOEASE_TEST_DATABASE_URL },
  async (t) => {
    const db = await testDatabase();
    t.after(() => db.close());
    await transaction(db.pool, async (client) => {
      await client.query(
        'CREATE TABLE schema_migration(version text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())',
      );
      for (const version of previousMigrations) {
        const sql = await readFile(
          new URL(`../../migrations/${version}`, import.meta.url),
          'utf8',
        );
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migration(version,checksum) VALUES($1,$2)',
          [version, createHash('sha256').update(sql).digest('hex')],
        );
      }
    });
    const ownerId = await addAccount(db.pool);
    await addCatalog(db.pool);
    await db.pool.query(
      "INSERT INTO email_challenge(id,user_id,code_hash,expires_at,purpose) VALUES($1,$2,'test-only-code',now()+interval '10 minutes','password_recovery')",
      [randomUUID(), ownerId],
    );
    await db.pool.query(
      "INSERT INTO user_session(token_hash,user_id,expires_at) VALUES('test-only-session',$1,now()+interval '1 hour')",
      [ownerId],
    );
    const tables = [
      'user_account',
      'email_challenge',
      'user_session',
      'catalog_item',
      'place',
      'catalog_category',
    ];
    const before = await Promise.all(
      tables.map(
        async (table) => (await db.pool.query(`SELECT * FROM ${table}`)).rows,
      ),
    );
    const oldLedger = (
      await db.pool.query('SELECT * FROM schema_migration ORDER BY version')
    ).rows;
    const fourth = '004_outings.sql';
    const sql = await readFile(
      new URL(`../../migrations/${fourth}`, import.meta.url),
      'utf8',
    );
    await transaction(db.pool, async (client) => {
      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migration(version,checksum) VALUES($1,$2)',
        [fourth, createHash('sha256').update(sql).digest('hex')],
      );
    });
    const oldOuting = await addOuting(db.pool, ownerId);
    const oldShare = (
      await db.pool.query(
        "INSERT INTO share_link(id,outing_id,token_hash,expires_at,public_projection,outing_version) VALUES($1,$2,$3,now()+interval '2 days',$4,1) RETURNING *",
        [
          randomUUID(),
          oldOuting,
          '2'.repeat(64),
          { title: 'Legacy snapshot', proposedTime: null, items: [] },
        ],
      )
    ).rows[0];
    await migrate(db.pool);
    assert.deepEqual(
      (
        await db.pool.query('SELECT * FROM share_link WHERE id=$1', [
          oldShare.id,
        ])
      ).rows[0],
      { ...oldShare, mode: 'snapshot', trip_id: null, trip_version: null },
    );
    assert.deepEqual(
      await Promise.all(
        tables.map(
          async (table) => (await db.pool.query(`SELECT * FROM ${table}`)).rows,
        ),
      ),
      before,
    );
    const newLedger = (
      await db.pool.query('SELECT * FROM schema_migration ORDER BY version')
    ).rows;
    assert.deepEqual(newLedger.slice(0, 3), oldLedger);
    assert.deepEqual(
      newLedger.map((row: { version: string }) => row.version),
      [
        ...previousMigrations,
        fourth,
        '005_outing_invitations.sql',
        '006_trips.sql',
        '007_rewards.sql',
      ],
    );
    await addOuting(db.pool, ownerId);
    const outingBeforeRerun = (await db.pool.query('SELECT * FROM outing'))
      .rows;
    await migrate(db.pool);
    assert.deepEqual(
      (await db.pool.query('SELECT * FROM schema_migration ORDER BY version'))
        .rows,
      newLedger,
    );
    assert.deepEqual(
      (await db.pool.query('SELECT * FROM outing')).rows,
      outingBeforeRerun,
    );
  },
);

test(
  'Outings physical constraints preserve ordered choices, references, private link receipts and atomicity',
  { skip: !process.env.GOEASE_TEST_DATABASE_URL },
  async (t) => {
    const db = await testDatabase();
    t.after(() => db.close());
    await migrate(db.pool);
    const ownerId = await addAccount(db.pool);
    const otherOwnerId = await addAccount(db.pool);
    const catalogIds = await addCatalog(db.pool, 6);

    await t.test(
      'draft allows zero choices but ready requires at least one',
      async () => {
        const id = await addOuting(db.pool, ownerId);
        await assert.rejects(
          db.pool.query("UPDATE outing SET status='ready' WHERE id=$1", [id]),
          { code: '23514' },
        );
        assert.equal(
          (await db.pool.query('SELECT status FROM outing WHERE id=$1', [id]))
            .rows[0].status,
          'draft',
        );
        await transaction(db.pool, async (client) => {
          await client.query("UPDATE outing SET status='ready' WHERE id=$1", [
            id,
          ]);
          await client.query('INSERT INTO outing_item VALUES($1,$2,1,NULL)', [
            id,
            catalogIds[0],
          ]);
        });
        await assert.rejects(
          db.pool.query('DELETE FROM outing_item WHERE outing_id=$1', [id]),
          { code: '23514' },
        );
        assert.equal(
          (
            await db.pool.query(
              'SELECT count(*)::int n FROM outing_item WHERE outing_id=$1',
              [id],
            )
          ).rows[0].n,
          1,
        );
      },
    );

    await t.test(
      'five choices are allowed; gaps, duplicates and a sixth choice are rejected',
      async () => {
        const id = await addOuting(db.pool, ownerId);
        await transaction(db.pool, async (client) => {
          for (let index = 0; index < 5; index++) {
            await client.query(
              'INSERT INTO outing_item VALUES($1,$2,$3,NULL)',
              [id, catalogIds[index], index + 1],
            );
          }
          await client.query("UPDATE outing SET status='ready' WHERE id=$1", [
            id,
          ]);
        });
        for (const position of [0, 6]) {
          await assert.rejects(
            db.pool.query('INSERT INTO outing_item VALUES($1,$2,$3,NULL)', [
              id,
              catalogIds[5],
              position,
            ]),
            { code: '23514' },
          );
        }
        await assert.rejects(
          db.pool.query('INSERT INTO outing_item VALUES($1,$2,1,NULL)', [
            id,
            catalogIds[5],
          ]),
          { code: '23505' },
        );
        await assert.rejects(
          db.pool.query(
            'DELETE FROM outing_item WHERE outing_id=$1 AND position=2',
            [id],
          ),
          { code: '23514' },
        );
        const another = await addOuting(db.pool, ownerId);
        await db.pool.query('INSERT INTO outing_item VALUES($1,$2,1,NULL)', [
          another,
          catalogIds[0],
        ]);
        await assert.rejects(
          db.pool.query('INSERT INTO outing_item VALUES($1,$2,2,NULL)', [
            another,
            catalogIds[0],
          ]),
          { code: '23505' },
        );
        await assert.rejects(
          db.pool.query('INSERT INTO outing_item VALUES($1,$2,3,NULL)', [
            another,
            catalogIds[1],
          ]),
          { code: '23514' },
        );
      },
    );

    await t.test(
      'reordering and failed replacement preserve complete transactions',
      async () => {
        const id = await addOuting(db.pool, ownerId);
        await transaction(db.pool, async (client) => {
          await client.query(
            'INSERT INTO outing_item VALUES($1,$2,1,$3),($1,$4,2,$5)',
            [id, catalogIds[0], 'Private A', catalogIds[1], 'Private B'],
          );
          await client.query("UPDATE outing SET status='ready' WHERE id=$1", [
            id,
          ]);
        });
        await transaction(db.pool, async (client) => {
          await client.query('DELETE FROM outing_item WHERE outing_id=$1', [
            id,
          ]);
          await client.query(
            'INSERT INTO outing_item VALUES($1,$2,1,$3),($1,$4,2,$5)',
            [id, catalogIds[1], 'Private B', catalogIds[0], 'Private A'],
          );
        });
        const before = (
          await db.pool.query(
            'SELECT * FROM outing_item WHERE outing_id=$1 ORDER BY position',
            [id],
          )
        ).rows;
        assert.deepEqual(
          before.map((row: { note: string }) => row.note),
          ['Private B', 'Private A'],
        );
        await assert.rejects(
          transaction(db.pool, async (client) => {
            await client.query('DELETE FROM outing_item WHERE outing_id=$1', [
              id,
            ]);
            await client.query('INSERT INTO outing_item VALUES($1,$2,1,NULL)', [
              id,
              catalogIds[2],
            ]);
            await client.query('INSERT INTO outing_item VALUES($1,$2,2,NULL)', [
              id,
              randomUUID(),
            ]);
          }),
          { code: '23503' },
        );
        assert.deepEqual(
          (
            await db.pool.query(
              'SELECT * FROM outing_item WHERE outing_id=$1 ORDER BY position',
              [id],
            )
          ).rows,
          before,
        );
      },
    );

    await t.test(
      'moving a choice validates its old and new parent',
      async () => {
        const first = await addOuting(db.pool, ownerId);
        const second = await addOuting(db.pool, ownerId);
        await transaction(db.pool, async (client) => {
          await client.query('INSERT INTO outing_item VALUES($1,$2,1,NULL)', [
            first,
            catalogIds[0],
          ]);
          await client.query("UPDATE outing SET status='ready' WHERE id=$1", [
            first,
          ]);
        });
        await assert.rejects(
          db.pool.query(
            'UPDATE outing_item SET outing_id=$1 WHERE outing_id=$2',
            [second, first],
          ),
          { code: '23514' },
        );
        await db.pool.query("UPDATE outing SET status='draft' WHERE id=$1", [
          first,
        ]);
        await db.pool.query(
          'UPDATE outing_item SET outing_id=$1 WHERE outing_id=$2',
          [second, first],
        );
        await assert.rejects(
          db.pool.query(
            'UPDATE outing_item SET outing_id=$1,position=2 WHERE outing_id=$2',
            [first, second],
          ),
          { code: '23514' },
        );
      },
    );

    await t.test(
      'concurrent child writes serialize parent checks before accepting positions',
      async () => {
        const id = await addOuting(db.pool, ownerId);
        await db.pool.query(
          'INSERT INTO outing_item VALUES($1,$2,1,NULL),($1,$3,2,NULL)',
          [id, catalogIds[0], catalogIds[1]],
        );
        const first = await db.pool.connect();
        const second = await db.pool.connect();
        try {
          await first.query('BEGIN');
          await second.query('BEGIN');
          await first.query(
            'DELETE FROM outing_item WHERE outing_id=$1 AND position=2',
            [id],
          );
          await second.query('INSERT INTO outing_item VALUES($1,$2,3,NULL)', [
            id,
            catalogIds[2],
          ]);
          await first.query('SET CONSTRAINTS ALL IMMEDIATE');
          let secondFinished = false;
          const secondCommit = second.query('COMMIT').then(
            () => {
              secondFinished = true;
              return null;
            },
            (error: unknown) => {
              secondFinished = true;
              return error;
            },
          );
          await setTimeout(25);
          assert.equal(
            secondFinished,
            false,
            'The second check must wait for its parent lock.',
          );
          await first.query('COMMIT');
          const error = await secondCommit;
          assert(error && typeof error === 'object' && 'code' in error);
          assert.equal(error.code, '23514');
          assert.deepEqual(
            (
              await db.pool.query(
                'SELECT position FROM outing_item WHERE outing_id=$1 ORDER BY position',
                [id],
              )
            ).rows,
            [{ position: 1 }],
          );
        } finally {
          await first.query('ROLLBACK');
          await second.query('ROLLBACK');
          first.release();
          second.release();
        }
      },
    );

    await t.test(
      'owner-scoped creation keys survive soft deletion and references fail closed',
      async () => {
        const key = randomUUID();
        const id = randomUUID();
        const insert = (
          outingId: string,
          owner: string,
          creationHash = 'a'.repeat(64),
        ) =>
          db.pool.query(
            "INSERT INTO outing(id,owner_id,creation_key,creation_hash,title,status) VALUES($1,$2,$3,$4,'TEST FIXTURE receipt','draft')",
            [outingId, owner, key, creationHash],
          );
        await insert(id, ownerId);
        await db.pool.query('UPDATE outing SET deleted_at=now() WHERE id=$1', [
          id,
        ]);
        await assert.rejects(insert(randomUUID(), ownerId), { code: '23505' });
        await insert(randomUUID(), otherOwnerId);
        await assert.rejects(insert(randomUUID(), randomUUID()), {
          code: '23503',
        });
        await assert.rejects(
          insert(randomUUID(), otherOwnerId, 'raw-request'),
          { code: '23514' },
        );
        await assert.rejects(
          db.pool.query('INSERT INTO outing_item VALUES($1,$2,1,NULL)', [
            randomUUID(),
            catalogIds[0],
          ]),
          { code: '23503' },
        );
        await assert.rejects(
          db.pool.query('INSERT INTO outing_item VALUES($1,$2,1,$3)', [
            id,
            catalogIds[0],
            'x'.repeat(501),
          ]),
          { code: '23514' },
        );
        for (const title of ['', ' ', ' padded ', 'x'.repeat(121)]) {
          await assert.rejects(
            db.pool.query('UPDATE outing SET title=$2 WHERE id=$1', [
              id,
              title,
            ]),
            { code: '23514' },
          );
        }
      },
    );

    await t.test(
      'share receipts enforce hashes, explicit expiry, projection shape and audit atomicity',
      async () => {
        const id = await addOuting(db.pool, ownerId);
        const shareId = randomUUID();
        const hash = 'b'.repeat(64);
        await db.pool.query(
          "INSERT INTO share_link(id,outing_id,token_hash,expires_at,public_projection,outing_version) VALUES($1,$2,$3,now()+interval '1 day','{}',1)",
          [shareId, id, hash],
        );
        await assert.rejects(
          db.pool.query(
            "INSERT INTO share_link(id,outing_id,token_hash,expires_at,public_projection,outing_version) VALUES($1,$2,$3,now()+interval '1 day','{}',1)",
            [randomUUID(), id, hash],
          ),
          { code: '23505' },
        );
        await assert.rejects(
          db.pool.query('UPDATE share_link SET token_hash=$2 WHERE id=$1', [
            shareId,
            'raw-secret-token',
          ]),
          { code: '23514' },
        );
        await assert.rejects(
          db.pool.query(
            'UPDATE share_link SET expires_at=created_at WHERE id=$1',
            [shareId],
          ),
          { code: '23514' },
        );
        await assert.rejects(
          db.pool.query('UPDATE share_link SET expires_at=NULL WHERE id=$1', [
            shareId,
          ]),
          { code: '23502' },
        );
        await assert.rejects(
          db.pool.query(
            "UPDATE share_link SET public_projection='[]' WHERE id=$1",
            [shareId],
          ),
          { code: '23514' },
        );
        await assert.rejects(
          db.pool.query('UPDATE share_link SET outing_version=0 WHERE id=$1', [
            shareId,
          ]),
          { code: '23514' },
        );
        await db.pool.query(
          "INSERT INTO outing_audit(outing_id,actor_id,request_id,action,reason,version,share_link_id) VALUES($1,$2,$3,'share_created','Owner shared an outing snapshot.',1,$4)",
          [id, ownerId, randomUUID(), shareId],
        );
        for (const reason of [' ', 'x'.repeat(501)]) {
          await assert.rejects(
            db.pool.query(
              'UPDATE outing_audit SET reason=$2 WHERE outing_id=$1',
              [id, reason],
            ),
            { code: '23514' },
          );
        }
        await assert.rejects(
          transaction(db.pool, async (client) => {
            await client.query(
              'UPDATE share_link SET revoked_at=now() WHERE id=$1',
              [shareId],
            );
            await client.query(
              "INSERT INTO outing_audit(outing_id,actor_id,request_id,action,reason,version,share_link_id) VALUES($1,$2,$3,'share_revoked','Owner revoked the shared link.',1,$4)",
              [id, randomUUID(), randomUUID(), shareId],
            );
          }),
          { code: '23503' },
        );
        assert.equal(
          (
            await db.pool.query(
              'SELECT revoked_at FROM share_link WHERE id=$1',
              [shareId],
            )
          ).rows[0].revoked_at,
          null,
        );
        assert.equal(
          (
            await db.pool.query(
              'SELECT count(*)::int n FROM outing_audit WHERE outing_id=$1',
              [id],
            )
          ).rows[0].n,
          1,
        );
      },
    );
  },
);
