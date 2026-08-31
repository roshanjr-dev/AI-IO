"""
AI-IO — SQLAlchemy ORM Models
Mirrors the MySQL schema exactly. Every entity and relationship traces
back to a source_records row (provenance chain).
"""
from datetime import datetime
from extensions import db



class SourceRecord(db.Model):
    __tablename__ = 'source_records'
    
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    source_type = db.Column(db.String(50), nullable=False)       # FIR | CDR | TRANSACTION | SURVEILLANCE
    source_file = db.Column(db.String(500), nullable=False)
    record_index = db.Column(db.Integer, nullable=False)          # row or line number
    raw_content = db.Column(db.Text, nullable=False)
    record_date = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    # Back-references
    entities = db.relationship('Entity', backref='source_record', lazy='dynamic')
    relationships = db.relationship('Relationship', backref='source_record', lazy='dynamic')
    
    def to_dict(self):
        return {
            'id': self.id,
            'source_type': self.source_type,
            'source_file': self.source_file,
            'record_index': self.record_index,
            'raw_content': self.raw_content,
            'record_date': self.record_date.isoformat() if self.record_date else None,
            'created_at': self.created_at.isoformat() if self.created_at else None,
        }


class Entity(db.Model):
    __tablename__ = 'entities'
    
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    entity_type = db.Column(db.String(50), nullable=False)       # PERSON | PHONE | VEHICLE | LOCATION | CASE | ACCOUNT
    value = db.Column(db.String(500), nullable=False)
    confidence = db.Column(db.Float, nullable=True)
    source_record_id = db.Column(db.Integer, db.ForeignKey('source_records.id'), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    def to_dict(self):
        return {
            'id': self.id,
            'entity_type': self.entity_type,
            'value': self.value,
            'confidence': self.confidence,
            'source_record_id': self.source_record_id,
            'created_at': self.created_at.isoformat() if self.created_at else None,
        }


class Relationship(db.Model):
    __tablename__ = 'relationships'
    
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    entity_a_id = db.Column(db.Integer, db.ForeignKey('entities.id'), nullable=False)
    entity_b_id = db.Column(db.Integer, db.ForeignKey('entities.id'), nullable=False)
    relationship_type = db.Column(db.String(50), nullable=False)  # CALLED | MET | USED | TRANSFERRED | VISITED | MENTIONED_IN
    relationship_date = db.Column(db.DateTime, nullable=True)
    source_record_id = db.Column(db.Integer, db.ForeignKey('source_records.id'), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    entity_a = db.relationship('Entity', foreign_keys=[entity_a_id], backref='relationships_as_a')
    entity_b = db.relationship('Entity', foreign_keys=[entity_b_id], backref='relationships_as_b')
    
    def to_dict(self):
        return {
            'id': self.id,
            'entity_a_id': self.entity_a_id,
            'entity_b_id': self.entity_b_id,
            'relationship_type': self.relationship_type,
            'relationship_date': self.relationship_date.isoformat() if self.relationship_date else None,
            'source_record_id': self.source_record_id,
            'created_at': self.created_at.isoformat() if self.created_at else None,
        }


class AliasMatch(db.Model):
    __tablename__ = 'alias_matches'
    
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    entity_a_id = db.Column(db.Integer, db.ForeignKey('entities.id'), nullable=False)
    entity_b_id = db.Column(db.Integer, db.ForeignKey('entities.id'), nullable=False)
    similarity_score = db.Column(db.Float, nullable=False)
    shared_identifier = db.Column(db.String(500), nullable=True)
    status = db.Column(db.String(20), nullable=False, default='PENDING')  # PENDING | CONFIRMED | REJECTED
    reviewed_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    entity_a = db.relationship('Entity', foreign_keys=[entity_a_id], backref='alias_matches_as_a')
    entity_b = db.relationship('Entity', foreign_keys=[entity_b_id], backref='alias_matches_as_b')
    
    def to_dict(self):
        return {
            'id': self.id,
            'entity_a_id': self.entity_a_id,
            'entity_b_id': self.entity_b_id,
            'similarity_score': self.similarity_score,
            'shared_identifier': self.shared_identifier,
            'status': self.status,
            'reviewed_at': self.reviewed_at.isoformat() if self.reviewed_at else None,
            'created_at': self.created_at.isoformat() if self.created_at else None,
        }
