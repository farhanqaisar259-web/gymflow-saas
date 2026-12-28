async function up(db) {
  const { rows: col } = await db.query(
    "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='gym_members' AND COLUMN_NAME='user_id'"
  );
  if (!col.length) {
    await db.query(`ALTER TABLE gym_members
      ADD COLUMN user_id INT UNSIGNED NULL AFTER person_id,
      ADD CONSTRAINT gym_members_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
      ADD UNIQUE INDEX gym_members_org_user_uq (organization_id, user_id)`);
  }

  await db.query(`CREATE TABLE IF NOT EXISTS facility_cleaning_tasks (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    organization_id INT UNSIGNED NOT NULL,
    zone_name VARCHAR(120) NOT NULL,
    shift_label VARCHAR(60) NOT NULL DEFAULT 'Morning',
    task_date DATE NOT NULL,
    status VARCHAR(20) CHARACTER SET ascii NOT NULL DEFAULT 'pending',
    notes VARCHAR(500) NULL,
    completed_by_user_id INT UNSIGNED NULL,
    completed_at TIMESTAMP(3) NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
    FOREIGN KEY(completed_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
    CHECK(status IN ('pending','in_progress','completed')),
    INDEX facility_cleaning_daily_idx (organization_id, task_date, status, shift_label)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await db.query(`CREATE TABLE IF NOT EXISTS member_fitness_plans (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    organization_id INT UNSIGNED NOT NULL,
    member_id INT UNSIGNED NOT NULL,
    trainer_user_id INT UNSIGNED NULL,
    goal VARCHAR(120) NOT NULL,
    calories_target INT UNSIGNED NULL,
    protein_target_g INT UNSIGNED NULL,
    workout_plan TEXT NOT NULL,
    diet_plan TEXT NOT NULL,
    notes TEXT NULL,
    status VARCHAR(20) CHARACTER SET ascii NOT NULL DEFAULT 'active',
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    FOREIGN KEY(organization_id, member_id) REFERENCES gym_members(organization_id, id) ON DELETE CASCADE,
    FOREIGN KEY(trainer_user_id) REFERENCES users(id) ON DELETE SET NULL,
    CHECK(status IN ('active','archived')),
    INDEX member_fitness_plans_member_idx (organization_id, member_id, status, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await db.query(`CREATE TABLE IF NOT EXISTS member_progress_logs (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    organization_id INT UNSIGNED NOT NULL,
    member_id INT UNSIGNED NOT NULL,
    recorded_by_user_id INT UNSIGNED NULL,
    log_date DATE NOT NULL,
    weight_kg DECIMAL(5,2) NOT NULL,
    body_fat_pct DECIMAL(4,1) NULL,
    bmi DECIMAL(4,1) NULL,
    notes TEXT NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    FOREIGN KEY(organization_id, member_id) REFERENCES gym_members(organization_id, id) ON DELETE CASCADE,
    FOREIGN KEY(recorded_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX member_progress_logs_member_idx (organization_id, member_id, log_date)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await db.query(`CREATE TABLE IF NOT EXISTS cleaner_shifts (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    organization_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    shift_date DATE NOT NULL,
    clocked_in_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    clocked_out_at TIMESTAMP(3) NULL,
    FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX cleaner_shifts_org_user_idx (organization_id, user_id, shift_date)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}

async function down() {
  throw new Error("Cleaning and fitness plan history needs a supervised export before rollback.");
}

module.exports = { up, down };
