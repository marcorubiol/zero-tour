-- Purely additive. Apply before any client writes these modes.
-- To roll back the client, first map any new values to 'other' in travel_stage
-- if needed for compatibility. Leave the unused enum values in place.
ALTER TYPE public.transport_mode ADD VALUE IF NOT EXISTS 'van';
ALTER TYPE public.transport_mode ADD VALUE IF NOT EXISTS 'tram';
ALTER TYPE public.transport_mode ADD VALUE IF NOT EXISTS 'bicycle';
