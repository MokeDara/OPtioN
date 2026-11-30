-- OPtioN! — campus buildings for attendance. Done once per campus by the DSI team, in the Supabase
-- dashboard → SQL Editor, after the migrations (20261127000000_attendance.sql, 20261128000000_teaching.sql).
--
-- Only the building OUTLINES are loaded here (they never appear in the app). Rooms and each course's
-- classes (day, time, room) are filled in the DSI portal: sidebar → Rooms & timetable.
--
-- For a quick test at the Santa Tecla residence, run supabase/test-santa-tecla.sql instead.
--
-- 1. Get the outlines
--    a) https://overpass-turbo.eu — move the map so it shows the whole campus, paste this, press Run:
--         [out:json][timeout:25];
--         ( way["building"]({{bbox}}); relation["building"]({{bbox}}); );
--         out geom;
--    b) Export → GeoJSON → download (export.geojson).
--    c) Optional, at https://geojson.io (open the file): give the buildings that belong together the same
--       property  zone = PED  (e.g. blocks A, B, C) and  label = Complexo Pedagógico.
--       A building without "zone" becomes its own building, named after its OSM "name".
--       buffer_m = 40 on a building widens its radius (default 25 m).
--
-- 2. Replace the empty collection between the two $geo$ markers with the WHOLE content of your file,
--    then run. (Run as it is, it loads nothing and does no harm.)

select private.import_zones(
  'Azurém',          -- campus name
  $geo${"type":"FeatureCollection","features":[]}$geo$::jsonb,
  25                 -- default buffer around each building, in metres
) as buildings_loaded;

-- What is loaded now:
select campus, name, label, buffer_m, jsonb_array_length(geometry->'coordinates') as parts
from public.zones order by campus, name;

-- Rename or widen a building afterwards:
-- update public.zones set label = 'Complexo Pedagógico', buffer_m = 30 where campus = 'Azurém' and name = 'PED';
