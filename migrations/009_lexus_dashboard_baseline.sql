alter table fuel_profile alter column tank_percent set default 78.37837837837837;
alter table fuel_profile alter column gallons_override set default 14.5;
alter table fuel_profile alter column odometer_miles set default 176197;

update fuel_profile
set
  tank_percent = 78.37837837837837,
  gallons_override = 14.5,
  odometer_miles = 176197,
  updated_at = now()
where id = 'default'
  and odometer_miles = 0
  and tank_percent = 100
  and gallons_override is null;
