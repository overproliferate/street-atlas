alter table items add column if not exists scope text not null default 'personal';
alter table items add column if not exists business_tag text not null default '';
