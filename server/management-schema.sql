CREATE TABLE IF NOT EXISTS schools (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  address VARCHAR(255) NOT NULL DEFAULT '',
  contact VARCHAR(160) NOT NULL DEFAULT '',
  currency CHAR(3) NOT NULL DEFAULT 'XAF',
  logo MEDIUMTEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS school_classes (
  class_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  school_id BIGINT UNSIGNED NOT NULL,
  FOREIGN KEY (class_id) REFERENCES classes(id),
  FOREIGN KEY (school_id) REFERENCES schools(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS enrollments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  class_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NULL,
  matricule VARCHAR(50) NOT NULL,
  full_name VARCHAR(160) NOT NULL,
  enrolled_on DATE NOT NULL,
  registration_fee DECIMAL(12,2) NOT NULL DEFAULT 0,
  monthly_fee DECIMAL(12,2) NOT NULL DEFAULT 0,
  status ENUM('enrolled','withdrawn') NOT NULL DEFAULT 'enrolled',
  created_by BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_enrollment_class_matricule (class_id,matricule),
  FOREIGN KEY (class_id) REFERENCES classes(id),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS enrollment_payments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  enrollment_id BIGINT UNSIGNED NOT NULL,
  kind ENUM('registration','monthly') NOT NULL,
  payment_month CHAR(7) NULL,
  amount DECIMAL(12,2) NOT NULL,
  method ENUM('cash','mobile','transfer','cheque','card','other') NOT NULL,
  paid_on DATE NOT NULL,
  reference VARCHAR(100) NOT NULL DEFAULT '',
  recorded_by BIGINT UNSIGNED NOT NULL,
  void_reason VARCHAR(255) NULL,
  voided_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_payment_month (payment_month,enrollment_id),
  FOREIGN KEY (enrollment_id) REFERENCES enrollments(id),
  FOREIGN KEY (recorded_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS lesson_progress (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  class_id BIGINT UNSIGNED NOT NULL,
  subject_id BIGINT UNSIGNED NOT NULL,
  teacher_id BIGINT UNSIGNED NOT NULL,
  lesson_date DATE NOT NULL,
  period VARCHAR(80) NOT NULL,
  topic VARCHAR(255) NOT NULL,
  status ENUM('planned','started','completed') NOT NULL,
  notes TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_progress_class_date (class_id,lesson_date),
  FOREIGN KEY (class_id,subject_id) REFERENCES class_subjects(class_id,subject_id),
  FOREIGN KEY (teacher_id) REFERENCES users(id)
) ENGINE=InnoDB;
