"""
AI-IO — SQLAlchemy ORM Models
Mirrors the MySQL schema exactly. Every entity and relationship traces
back to a source_records row (provenance chain).
"""
from datetime import datetime
from extensions import db


class Agency(db.Model):
    __tablename__ = 'agencies'

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    name = db.Column(db.String(255), nullable=False)
    jurisdiction = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    # Relationships
    source_records = db.relationship('SourceRecord', backref='uploading_agency', lazy='dynamic')

    def __init__(self, name=None, jurisdiction=None, **kwargs):
        super().__init__(**kwargs)
        if name is not None:
            self.name = name
        if jurisdiction is not None:
            self.jurisdiction = jurisdiction

    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'jurisdiction': self.jurisdiction,
            'created_at': self.created_at.isoformat() if self.created_at else None,
        }


class Case(db.Model):
    __tablename__ = 'cases'

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    fir_number = db.Column(db.String(100), unique=True, nullable=False)
    agency_id = db.Column(db.Integer, db.ForeignKey('agencies.id'), nullable=True)
    station = db.Column(db.String(255), nullable=False)
    district = db.Column(db.String(100), nullable=True)
    state = db.Column(db.String(100), nullable=True)
    status = db.Column(db.String(20), nullable=False, default='OPEN')  # OPEN | CLOSED | COLD
    opened_date = db.Column(db.Date, nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    # Relationships
    agency = db.relationship('Agency', backref='cases')
    source_records = db.relationship('SourceRecord', backref='case', lazy='dynamic')
    entities = db.relationship('Entity', backref='case', lazy='dynamic')

    def __init__(self, fir_number=None, agency_id=None, station=None, district=None, state=None, status='OPEN', opened_date=None, **kwargs):
        super().__init__(**kwargs)
        if fir_number is not None:
            self.fir_number = fir_number
        if agency_id is not None:
            self.agency_id = agency_id
        if station is not None:
            self.station = station
        if district is not None:
            self.district = district
        if state is not None:
            self.state = state
        if status is not None:
            self.status = status
        if opened_date is not None:
            self.opened_date = opened_date

    def to_dict(self):
        return {
            'id': self.id,
            'fir_number': self.fir_number,
            'agency_id': self.agency_id,
            'station': self.station,
            'district': self.district,
            'state': self.state,
            'status': self.status,
            'opened_date': self.opened_date.isoformat() if self.opened_date else None,
            'created_at': self.created_at.isoformat() if self.created_at else None,
        }


class SourceRecord(db.Model):
    __tablename__ = 'source_records'

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    source_type = db.Column(db.String(50), nullable=False)       # FIR | CDR | TRANSACTION | SURVEILLANCE
    source_file = db.Column(db.String(500), nullable=False)
    record_index = db.Column(db.Integer, nullable=False)          # row or line number
    raw_content = db.Column(db.Text, nullable=False)
    record_date = db.Column(db.DateTime, nullable=True)
    uploading_agency_id = db.Column(db.Integer, db.ForeignKey('agencies.id'), nullable=True)
    uploading_officer = db.Column(db.String(255), nullable=True)
    official_record_number = db.Column(db.String(255), nullable=True)
    case_id = db.Column(db.Integer, db.ForeignKey('cases.id'), nullable=True)
    status = db.Column(db.String(50), nullable=False, default='PROCESSED')  # PROCESSED | NEEDS_REVIEW
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    # Back-references
    entities = db.relationship('Entity', backref='source_record', lazy='dynamic')
    relationships = db.relationship('Relationship', backref='source_record', lazy='dynamic')

    def __init__(self, source_type=None, source_file=None, record_index=None, raw_content=None, record_date=None, uploading_agency_id=None, uploading_officer=None, official_record_number=None, case_id=None, status='PROCESSED', **kwargs):
        super().__init__(**kwargs)
        if source_type is not None: self.source_type = source_type
        if source_file is not None: self.source_file = source_file
        if record_index is not None: self.record_index = record_index
        if raw_content is not None: self.raw_content = raw_content
        if record_date is not None: self.record_date = record_date
        if uploading_agency_id is not None: self.uploading_agency_id = uploading_agency_id
        if uploading_officer is not None: self.uploading_officer = uploading_officer
        if official_record_number is not None: self.official_record_number = official_record_number
        if case_id is not None: self.case_id = case_id
        if status is not None: self.status = status

    def to_dict(self):
        return {
            'id': self.id,
            'source_type': self.source_type,
            'source_file': self.source_file,
            'record_index': self.record_index,
            'raw_content': self.raw_content,
            'record_date': self.record_date.isoformat() if self.record_date else None,
            'uploading_agency_id': self.uploading_agency_id,
            'uploading_agency_name': self.uploading_agency.name if self.uploading_agency else None,
            'uploading_officer': self.uploading_officer,
            'official_record_number': self.official_record_number,
            'case_id': self.case_id,
            'fir_number': self.case.fir_number if self.case else None,
            'station': self.case.station if self.case else None,
            'status': self.status,
            'created_at': self.created_at.isoformat() if self.created_at else None,
        }


class Entity(db.Model):
    __tablename__ = 'entities'

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    entity_type = db.Column(db.String(50), nullable=False)       # PERSON | PHONE | VEHICLE | LOCATION | CASE | ACCOUNT
    value = db.Column(db.String(500), nullable=False)
    confidence = db.Column(db.Float, nullable=True)
    source_record_id = db.Column(db.Integer, db.ForeignKey('source_records.id'), nullable=False)
    case_id = db.Column(db.Integer, db.ForeignKey('cases.id'), nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def __init__(self, entity_type=None, value=None, confidence=None, source_record_id=None, case_id=None, **kwargs):
        super().__init__(**kwargs)
        if entity_type is not None: self.entity_type = entity_type
        if value is not None: self.value = value
        if confidence is not None: self.confidence = confidence
        if source_record_id is not None: self.source_record_id = source_record_id
        if case_id is not None: self.case_id = case_id

    def to_dict(self):
        agency_name = None
        station = None
        fir_number = None
        if self.case:
            station = self.case.station
            fir_number = self.case.fir_number
        elif self.source_record and self.source_record.case:
            station = self.source_record.case.station
            fir_number = self.source_record.case.fir_number

        if self.source_record and self.source_record.uploading_agency:
            agency_name = self.source_record.uploading_agency.name

        return {
            'id': self.id,
            'entity_type': self.entity_type,
            'value': self.value,
            'confidence': self.confidence,
            'source_record_id': self.source_record_id,
            'case_id': self.case_id or (self.source_record.case_id if self.source_record else None),
            'station': station,
            'fir_number': fir_number,
            'uploading_agency_name': agency_name,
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

    def __init__(self, entity_a_id=None, entity_b_id=None, relationship_type=None, relationship_date=None, source_record_id=None, **kwargs):
        super().__init__(**kwargs)
        if entity_a_id is not None: self.entity_a_id = entity_a_id
        if entity_b_id is not None: self.entity_b_id = entity_b_id
        if relationship_type is not None: self.relationship_type = relationship_type
        if relationship_date is not None: self.relationship_date = relationship_date
        if source_record_id is not None: self.source_record_id = source_record_id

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
    review_logs = db.relationship('AliasReviewLog', backref='alias_match', lazy='dynamic', cascade='all, delete-orphan')

    def __init__(self, entity_a_id=None, entity_b_id=None, similarity_score=None, shared_identifier=None, status='PENDING', reviewed_at=None, **kwargs):
        super().__init__(**kwargs)
        if entity_a_id is not None: self.entity_a_id = entity_a_id
        if entity_b_id is not None: self.entity_b_id = entity_b_id
        if similarity_score is not None: self.similarity_score = similarity_score
        if shared_identifier is not None: self.shared_identifier = shared_identifier
        if status is not None: self.status = status
        if reviewed_at is not None: self.reviewed_at = reviewed_at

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
            'review_history': [log.to_dict() for log in self.review_logs.order_by(AliasReviewLog.id.desc()).all()],
        }


class AliasReviewLog(db.Model):
    __tablename__ = 'alias_review_log'

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    alias_match_id = db.Column(db.Integer, db.ForeignKey('alias_matches.id'), nullable=False)
    action = db.Column(db.String(20), nullable=False)  # CONFIRMED | REJECTED | REVERSED
    performed_by = db.Column(db.String(255), nullable=False, default='Officer')
    performed_at = db.Column(db.DateTime, default=datetime.utcnow)

    def __init__(self, alias_match_id=None, action=None, performed_by='Officer', performed_at=None, **kwargs):
        super().__init__(**kwargs)
        if alias_match_id is not None: self.alias_match_id = alias_match_id
        if action is not None: self.action = action
        if performed_by is not None: self.performed_by = performed_by
        if performed_at is not None: self.performed_at = performed_at

    def to_dict(self):
        return {
            'id': self.id,
            'alias_match_id': self.alias_match_id,
            'action': self.action,
            'performed_by': self.performed_by,
            'performed_at': self.performed_at.isoformat() if self.performed_at else None,
        }
