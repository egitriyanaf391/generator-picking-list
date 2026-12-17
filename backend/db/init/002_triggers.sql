-- Trigger T-1…T-6, disalin dari docs/erd.md bagian "Aturan lintas baris (trigger)".
-- Ubah docs/erd.md dulu bila aturan ini berubah.

-- T-1: pesanan minimal 1 item (dicek saat COMMIT)
CREATE FUNCTION cek_pesanan_punya_item() RETURNS trigger AS $$
DECLARE v_order_id bigint;
BEGIN
  IF TG_TABLE_NAME = 'orders' THEN
    v_order_id := NEW.id;
  ELSE
    v_order_id := OLD.order_id;
  END IF;
  IF EXISTS (SELECT 1 FROM orders WHERE id = v_order_id)
     AND NOT EXISTS (SELECT 1 FROM order_items WHERE order_id = v_order_id) THEN
    RAISE EXCEPTION 'Pesanan % harus punya minimal 1 item', v_order_id;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_pesanan_punya_item_orders
  AFTER INSERT ON orders
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION cek_pesanan_punya_item();

CREATE CONSTRAINT TRIGGER trg_pesanan_punya_item_items
  AFTER DELETE OR UPDATE OF order_id ON order_items
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION cek_pesanan_punya_item();

-- T-2: picking list minimal 1 pesanan (dicek saat COMMIT)
CREATE FUNCTION cek_picking_list_punya_pesanan() RETURNS trigger AS $$
DECLARE v_pl_id bigint;
BEGIN
  IF TG_TABLE_NAME = 'picking_lists' THEN
    v_pl_id := NEW.id;
  ELSE
    v_pl_id := OLD.picking_list_id;
  END IF;
  IF EXISTS (SELECT 1 FROM picking_lists WHERE id = v_pl_id)
     AND NOT EXISTS (SELECT 1 FROM picking_list_orders WHERE picking_list_id = v_pl_id) THEN
    RAISE EXCEPTION 'Picking list % harus berisi minimal 1 pesanan', v_pl_id;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_picking_list_punya_pesanan_pl
  AFTER INSERT ON picking_lists
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION cek_picking_list_punya_pesanan();

CREATE CONSTRAINT TRIGGER trg_picking_list_punya_pesanan_plo
  AFTER DELETE ON picking_list_orders
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION cek_picking_list_punya_pesanan();

-- T-3: maks. 20 pesanan per picking list
CREATE FUNCTION cek_maks_20_pesanan() RETURNS trigger AS $$
BEGIN
  -- kunci baris picking list agar dua insert bersamaan tidak lolos batas
  PERFORM 1 FROM picking_lists WHERE id = NEW.picking_list_id FOR UPDATE;
  IF (SELECT count(*) FROM picking_list_orders
      WHERE picking_list_id = NEW.picking_list_id) >= 20 THEN
    RAISE EXCEPTION 'Picking list % sudah berisi 20 pesanan', NEW.picking_list_id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_maks_20_pesanan
  BEFORE INSERT ON picking_list_orders
  FOR EACH ROW EXECUTE FUNCTION cek_maks_20_pesanan();

-- T-4: keanggotaan batch tidak di-UPDATE
CREATE FUNCTION tolak_update_plo() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'picking_list_orders tidak bisa diubah; hapus lalu tambahkan ulang';
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_plo_tanpa_update
  BEFORE UPDATE ON picking_list_orders
  FOR EACH ROW EXECUTE FUNCTION tolak_update_plo();

-- T-5: kunci item pesanan yang sedang dalam batch
CREATE FUNCTION jaga_order_items() RETURNS trigger AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE')
     AND EXISTS (SELECT 1 FROM picking_list_orders WHERE order_id = OLD.order_id) THEN
    IF TG_OP = 'DELETE'
       OR (NEW.order_id, NEW.product_id, NEW.qty)
          IS DISTINCT FROM (OLD.order_id, OLD.product_id, OLD.qty) THEN
      RAISE EXCEPTION 'Pesanan % ada di picking list; itemnya tidak bisa diubah', OLD.order_id;
    END IF;
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    IF EXISTS (SELECT 1 FROM picking_list_orders WHERE order_id = NEW.order_id) THEN
      IF TG_OP = 'INSERT' OR NEW.order_id IS DISTINCT FROM OLD.order_id THEN
        RAISE EXCEPTION 'Pesanan % ada di picking list; tidak bisa menambah item', NEW.order_id;
      END IF;
    ELSIF NEW.picked_at IS NOT NULL THEN
      RAISE EXCEPTION 'picked_at hanya boleh diisi untuk pesanan dalam picking list';
    END IF;
    RETURN NEW;
  END IF;

  RETURN OLD;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_jaga_order_items
  BEFORE INSERT OR UPDATE OR DELETE ON order_items
  FOR EACH ROW EXECUTE FUNCTION jaga_order_items();

-- T-6: pesanan keluar dari batch -> centang direset
CREATE FUNCTION reset_picked_at() RETURNS trigger AS $$
BEGIN
  UPDATE order_items
  SET    picked_at = NULL
  WHERE  order_id = OLD.order_id
    AND  picked_at IS NOT NULL;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_reset_picked_at
  AFTER DELETE ON picking_list_orders
  FOR EACH ROW EXECUTE FUNCTION reset_picked_at();
