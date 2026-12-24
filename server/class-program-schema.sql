CREATE TABLE IF NOT EXISTS class_subject_programs (
  class_id BIGINT UNSIGNED NOT NULL,
  subject_id BIGINT UNSIGNED NOT NULL,
  description TEXT NOT NULL,
  topics TEXT NOT NULL,
  published TINYINT(1) NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (class_id,subject_id),
  FOREIGN KEY (class_id,subject_id) REFERENCES class_subjects(class_id,subject_id) ON DELETE CASCADE
) ENGINE=InnoDB;
