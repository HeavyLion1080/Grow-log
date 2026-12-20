-- Drying rooms (T56). Runs inside the migration transaction: nothing here uses the new value.
ALTER TYPE "public"."room_type" ADD VALUE 'drying';
