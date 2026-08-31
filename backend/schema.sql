-- AI-IO Database Schema
-- MySQL System of Record for all entities, relationships, and source provenance

CREATE DATABASE IF NOT EXISTS aiio_db;
USE aiio_db;

-- Source provenance anchor: every extracted item traces back here
CREATE TABLE IF NOT EXISTS source_records (
    id INT AUTO_INCREMENT PRIMARY KEY,
    source_type VARCHAR(50) NOT NULL COMMENT 'FIR | CDR | TRANSACTION | SURVEILLANCE',
    source_file VARCHAR(500) NOT NULL,
    record_index INT NOT NULL COMMENT 'Row or line number in source file',
    raw_content TEXT NOT NULL,
    record_date DATETIME NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_source_type (source_type),
    INDEX idx_source_file (source_file)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Extracted entities (nodes in the knowledge graph)
CREATE TABLE IF NOT EXISTS entities (
    id INT AUTO_INCREMENT PRIMARY KEY,
    entity_type VARCHAR(50) NOT NULL COMMENT 'PERSON | PHONE | VEHICLE | LOCATION | CASE | ACCOUNT',
    value VARCHAR(500) NOT NULL,
    confidence FLOAT NULL,
    source_record_id INT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (source_record_id) REFERENCES source_records(id) ON DELETE CASCADE,
    INDEX idx_entity_type (entity_type),
    INDEX idx_value (value),
    INDEX idx_source_record (source_record_id)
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
