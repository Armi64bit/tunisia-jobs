from database import db_manager


def test_engine_does_not_send_unsupported_locale_startup_option(monkeypatch):
    engine_options = {}

    class Engine:
        pass

    def fake_create_engine(db_url, **kwargs):
        engine_options.update(kwargs)
        return Engine()

    monkeypatch.setattr(db_manager, "create_engine", fake_create_engine)
    monkeypatch.setattr(db_manager.DBManager, "_ensure_scrape_run_tables", lambda self: None)
    monkeypatch.setattr(db_manager.DBManager, "_ensure_application_tables", lambda self: None)
    monkeypatch.setattr(db_manager.DBManager, "_backfill_scrape_runs", lambda self: None)
    monkeypatch.setattr(db_manager.DBManager, "_repair_empty_scrape_runs", lambda self: None)

    db_manager.DBManager()

    assert "lc_messages" not in engine_options.get("connect_args", {}).get("options", "")
