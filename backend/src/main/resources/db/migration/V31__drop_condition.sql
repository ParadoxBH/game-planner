-- Quando o drop vale, em texto livre: "Modo heroico", "Reputacao 2". Nulo: sempre.
ALTER TABLE drop_entry ADD COLUMN condition_text text;
