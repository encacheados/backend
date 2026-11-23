-- Las auditorías son una foto inmutable del cumplimiento
CREATE OR REPLACE FUNCTION prevent_compliance_audit_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Las filas de % son inmutables', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation',
          CONSTRAINT = TG_TABLE_NAME || '_immutable_chk';
END;
$$;

CREATE TRIGGER trg_compliance_audits_immutable
BEFORE UPDATE ON compliance_audits
FOR EACH ROW
EXECUTE FUNCTION prevent_compliance_audit_update();

CREATE TRIGGER trg_compliance_audit_targets_immutable
BEFORE UPDATE ON compliance_audit_targets
FOR EACH ROW
EXECUTE FUNCTION prevent_compliance_audit_update();