"""
AI-IO Backend — Flask Application Factory
"""
import os
import urllib.parse
from flask import Flask
from flask_sqlalchemy import SQLAlchemy
from flask_cors import CORS
from dotenv import load_dotenv
from extensions import db

load_dotenv()



def create_app():
    app = Flask(__name__)
    
    # --- Database Configuration ---
    db_mode = os.getenv('DB_MODE', 'sqlite')
    
    if db_mode == 'mysql':
        mysql_user = os.getenv('MYSQL_USER', 'root')
        raw_pass = os.getenv('MYSQL_PASSWORD', 'civic@123')
        mysql_pass = urllib.parse.quote_plus(raw_pass)
        mysql_host = os.getenv('MYSQL_HOST', 'localhost')
        mysql_port = os.getenv('MYSQL_PORT', '3306')
        mysql_db = os.getenv('MYSQL_DB', 'aiio_db')

        # Auto-create MySQL database if it doesn't exist yet
        try:
            import pymysql
            conn = pymysql.connect(
                host=mysql_host,
                port=int(mysql_port),
                user=mysql_user,
                password=raw_pass,
            )
            cursor = conn.cursor()
            cursor.execute(f"CREATE DATABASE IF NOT EXISTS `{mysql_db}`")
            conn.close()
        except Exception as pre_err:
            print(f"Notice: Pre-check DB creation: {pre_err}")

        app.config['SQLALCHEMY_DATABASE_URI'] = (
            f'mysql+pymysql://{mysql_user}:{mysql_pass}@{mysql_host}:{mysql_port}/{mysql_db}'
        )


    else:
        # SQLite fallback — zero dependency, works everywhere
        base_dir = os.path.abspath(os.path.dirname(__file__))
        db_path = os.path.join(base_dir, 'aiio.db')
        app.config['SQLALCHEMY_DATABASE_URI'] = f'sqlite:///{db_path}'
    
    app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
    app.config['SECRET_KEY'] = os.getenv('SECRET_KEY', 'dev-secret')
    app.config['MAX_CONTENT_LENGTH'] = 50 * 1024 * 1024  # 50 MB upload limit
    
    # Ensure upload directory exists
    upload_dir = os.path.join(os.path.abspath(os.path.dirname(__file__)), 'uploads')
    os.makedirs(upload_dir, exist_ok=True)
    app.config['UPLOAD_FOLDER'] = upload_dir
    
    # --- Extensions ---
    db.init_app(app)
    CORS(app, resources={r"/api/*": {"origins": "*"}})
    
    # --- Register Blueprints ---
    from routes.ingestion import ingestion_bp
    from routes.entities import entities_bp
    from routes.graph import graph_bp
    from routes.alias import alias_bp
    from routes.evidence import evidence_bp
    from routes.analytics import analytics_bp
    from routes.cases import cases_bp

    app.register_blueprint(ingestion_bp, url_prefix='/api/ingest')
    app.register_blueprint(entities_bp, url_prefix='/api/entities')
    app.register_blueprint(graph_bp, url_prefix='/api/graph')
    app.register_blueprint(alias_bp, url_prefix='/api/alias')
    app.register_blueprint(evidence_bp, url_prefix='/api/evidence')
    app.register_blueprint(analytics_bp, url_prefix='/api/analytics')
    app.register_blueprint(cases_bp, url_prefix='/api')

    # --- Health Check ---
    @app.route('/api/health')
    def health():
        return {'status': 'ok', 'db_mode': db_mode}

    # --- Create Tables ---
    with app.app_context():
        from models import Agency, Case, SourceRecord, Entity, Relationship, AliasMatch, AliasReviewLog  # noqa
        db.create_all()

    return app


if __name__ == '__main__':
    app = create_app()
    app.run(debug=True, port=5000)

