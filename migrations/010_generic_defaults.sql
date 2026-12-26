-- Column defaults only. Existing stored fuel profiles are left unchanged
-- so a live deployment keeps its current vehicle, odometer, and device id.
alter table fuel_profile alter column vehicle_name set default 'Example Sedan';
alter table fuel_profile alter column tank_capacity set default 15;
alter table fuel_profile alter column avg_mpg set default 25;
alter table fuel_profile alter column city_mpg set default 22;
alter table fuel_profile alter column highway_mpg set default 30;
alter table fuel_profile alter column fuel_grade set default 'regular';
alter table fuel_profile alter column octane_min set default 87;
alter table fuel_profile alter column octane_max set default 87;
alter table fuel_profile alter column tank_percent set default 100;
alter table fuel_profile alter column gallons_override set default null;
alter table fuel_profile alter column odometer_miles set default 0;
alter table fuel_profile alter column primary_device_id set default 'example-phone';
