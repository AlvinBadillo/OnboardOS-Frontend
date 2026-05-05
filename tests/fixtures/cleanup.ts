import { Pool } from 'pg';

let pool: Pool | null = null;

function getPool() {
  const connectionString =
    process.env.PLAYWRIGHT_DATABASE_URL?.trim()
    || process.env.DATABASE_URL?.trim()
    || 'postgres://onboarding:onboarding@localhost:5432/onboarding?sslmode=disable';
  if (!connectionString) {
    throw new Error('Missing required Playwright env var: PLAYWRIGHT_DATABASE_URL');
  }

  if (!pool) {
    pool = new Pool({
      connectionString,
    });
  }

  return pool;
}

export class PlaywrightDataCleaner {
  constructor(private readonly prefix: string) {}

  async cleanup() {
    const db = getPool();
    const likePattern = `${this.prefix}%`;

    await db.query('BEGIN');

    try {
      await db.query(
        `
DELETE FROM step_blocker_audit
WHERE step_instance_id IN (
  SELECT si.step_instance_id
  FROM step_instance si
  JOIN phase_instance pi ON pi.phase_instance_id = si.phase_instance_id
  JOIN onboarding_instance oi ON oi.instance_id = pi.instance_id
  LEFT JOIN client c ON c.client_id = oi.client_id
  LEFT JOIN onboarding_template ot ON ot.template_id = oi.template_id
  WHERE lower(c.name) LIKE lower($1)
     OR c.business_email::text LIKE $1
     OR c.primary_contact_email::text LIKE $1
     OR lower(ot.name) LIKE lower($1)
);
`,
        [likePattern],
      );

      await db.query(
        `
DELETE FROM step_blocker
WHERE step_instance_id IN (
  SELECT si.step_instance_id
  FROM step_instance si
  JOIN phase_instance pi ON pi.phase_instance_id = si.phase_instance_id
  JOIN onboarding_instance oi ON oi.instance_id = pi.instance_id
  LEFT JOIN client c ON c.client_id = oi.client_id
  LEFT JOIN onboarding_template ot ON ot.template_id = oi.template_id
  WHERE lower(c.name) LIKE lower($1)
     OR c.business_email::text LIKE $1
     OR c.primary_contact_email::text LIKE $1
     OR lower(ot.name) LIKE lower($1)
);
`,
        [likePattern],
      );

      await db.query(
        `
DELETE FROM onboarding_template_assignment_audit
WHERE client_id IN (
  SELECT client_id
  FROM client
  WHERE lower(name) LIKE lower($1)
     OR business_email::text LIKE $1
     OR primary_contact_email::text LIKE $1
)
   OR template_id IN (
     SELECT template_id
     FROM onboarding_template
     WHERE lower(name) LIKE lower($1)
   )
   OR instance_id IN (
     SELECT oi.instance_id
     FROM onboarding_instance oi
     LEFT JOIN client c ON c.client_id = oi.client_id
     LEFT JOIN onboarding_template ot ON ot.template_id = oi.template_id
     WHERE lower(c.name) LIKE lower($1)
        OR c.business_email::text LIKE $1
        OR c.primary_contact_email::text LIKE $1
        OR lower(ot.name) LIKE lower($1)
   );
`,
        [likePattern],
      );

      await db.query(
        `
DELETE FROM onboarding_instance
WHERE client_id IN (
  SELECT client_id
  FROM client
  WHERE lower(name) LIKE lower($1)
     OR business_email::text LIKE $1
     OR primary_contact_email::text LIKE $1
)
   OR template_id IN (
     SELECT template_id
     FROM onboarding_template
     WHERE lower(name) LIKE lower($1)
   );
`,
        [likePattern],
      );

      await db.query(
        `
DELETE FROM onboarding_template
WHERE lower(name) LIKE lower($1);
`,
        [likePattern],
      );

      await db.query(
        `
DELETE FROM client
WHERE lower(name) LIKE lower($1)
   OR business_email::text LIKE $1
   OR primary_contact_email::text LIKE $1;
`,
        [likePattern],
      );

      await db.query(
        `
DELETE FROM app_user
WHERE lower(name) LIKE lower($1)
   OR email LIKE $1;
`,
        [likePattern],
      );

      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    }
  }
}
