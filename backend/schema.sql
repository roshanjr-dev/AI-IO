-- AI-IO Database Schema
-- MySQL System of Record for all entities, relationships, and source provenance

CREATE DATABASE IF NOT EXISTS aiio_db;
USE aiio_db;

-- Agencies / Police Stations
CREATE TABLE IF NOT EXISTS agencies (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    jurisdiction VARCHAR(255) NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Case / FIR Records (real-world case anchor)
CREATE TABLE IF NOT EXISTS cases (
    id INT AUTO_INCREMENT PRIMARY KEY,
    fir_number VARCHAR(100) NOT NULL UNIQUE,
    station VARCHAR(255) NOT NULL,
    district VARCHAR(100) NULL,
    state VARCHAR(100) NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN' COMMENT 'OPEN | CLOSED | COLD',
    opened_date DATE NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_fir (fir_number),
    INDEX idx_station (station)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Source provenance anchor: every extracted item traces back here
CREATE TABLE IF NOT EXISTS source_records (
    id INT AUTO_INCREMENT PRIMARY KEY,
    source_type VARCHAR(50) NOT NULL COMMENT 'FIR | CDR | TRANSACTION | SURVEILLANCE',
    source_file VARCHAR(500) NOT NULL,
    record_index INT NOT NULL COMMENT 'Row or line number in source file',
    raw_content TEXT NOT NULL,
    record_date DATETIME NULL,
    uploading_agency_id INT NULL,
    uploading_officer VARCHAR(255) NULL,
    official_record_number VARCHAR(255) NULL COMMENT 'Human/legal reference number',
    case_id INT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'PROCESSED' COMMENT 'PROCESSED | NEEDS_REVIEW',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (uploading_agency_id) REFERENCES agencies(id) ON DELETE SET NULL,
    FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE SET NULL,
    INDEX idx_source_type (source_type),
    INDEX idx_source_file (source_file),
    INDEX idx_official_rec (official_record_number),
    INDEX idx_case_id (case_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Extracted entities (nodes in the knowledge graph)
CREATE TABLE IF NOT EXISTS entities (
    id INT AUTO_INCREMENT PRIMARY KEY,
    entity_type VARCHAR(50) NOT NULL COMMENT 'PERSON | PHONE | VEHICLE | LOCATION | CASE | ACCOUNT',
    value VARCHAR(500) NOT NULL,
    confidence FLOAT NULL,
    source_record_id INT NOT NULL,
    case_id INT NULL COMMENT 'FK to cases.id if linked to a case',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (source_record_id) REFERENCES source_records(id) ON DELETE CASCADE,
    FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE SET NULL,
    INDEX idx_entity_type (entity_type),
    INDEX idx_value (value),
    INDEX idx_source_record (source_record_id),
    INDEX idx_entity_case (case_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Relationships between entities (edges in the knowledge graph)
CREATE TABLE IF NOT EXISTS relationships (
    id INT AUTO_INCREMENT PRIMARY KEY,
    entity_a_id INT NOT NULL,
    entity_b_id INT NOT NULL,
    relationship_type VARCHAR(50) NOT NULL COMMENT 'CALLED | MET | USED | TRANSFERRED | VISITED | MENTIONED_IN',
    relationship_date DATETIME NULL,
    source_record_id INT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (entity_a_id) REFERENCES entities(id) ON DELETE CASCADE,
    FOREIGN KEY (entity_b_id) REFERENCES entities(id) ON DELETE CASCADE,
    FOREIGN KEY (source_record_id) REFERENCES source_records(id) ON DELETE CASCADE,
    INDEX idx_entity_a (entity_a_id),
    INDEX idx_entity_b (entity_b_id),
    INDEX idx_rel_type (relationship_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Alias match queue for human-in-the-loop entity resolution
CREATE TABLE IF NOT EXISTS alias_matches (
    id INT AUTO_INCREMENT PRIMARY KEY,
    entity_a_id INT NOT NULL,
    entity_b_id INT NOT NULL,
    similarity_score FLOAT NOT NULL,
    shared_identifier VARCHAR(500) COMMENT 'What corroborated the match, e.g. phone: 9871111111',
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING | CONFIRMED | REJECTED',
    reviewed_at DATETIME NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (entity_a_id) REFERENCES entities(id) ON DELETE CASCADE,
    FOREIGN KEY (entity_b_id) REFERENCES entities(id) ON DELETE CASCADE,
    INDEX idx_status (status),
    INDEX idx_entity_a_alias (entity_a_id),
    INDEX idx_entity_b_alias (entity_b_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Alias Review Audit Log for human decision provenance and reversibility
CREATE TABLE IF NOT EXISTS alias_review_log (
    id INT AUTO_INCREMENT PRIMARY KEY,
    alias_match_id INT NOT NULL,
    action VARCHAR(20) NOT NULL COMMENT 'CONFIRMED | REJECTED | REVERSED',
    performed_by VARCHAR(255) NOT NULL DEFAULT 'Officer',
    performed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (alias_match_id) REFERENCES alias_matches(id) ON DELETE CASCADE,
    INDEX idx_alias_match (alias_match_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

