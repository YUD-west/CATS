-- Harden reservation CHECK constraint against SQL NULL three-valued logic.
-- Ensure ACTIVE reservations explicitly require active_classroom_id IS NOT NULL.
ALTER TABLE `reservations` DROP CHECK `chk_reservations_active_classroom`;

ALTER TABLE `reservations`
    ADD CONSTRAINT `chk_reservations_active_classroom`
    CHECK (
        (`status` = 'ACTIVE' AND `active_classroom_id` IS NOT NULL AND `active_classroom_id` = `classroom_id`)
        OR
        (`status` IN ('RELEASED', 'CANCELLED') AND `active_classroom_id` IS NULL)
    );
