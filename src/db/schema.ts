export const SCHEMA = /* sql */ `
create table if not exists staff (
  id int primary key,
  name text not null,
  role text not null
);

create table if not exists services (
  id text primary key,
  name text not null,
  minutes int not null check (minutes > 0),
  buffer int not null default 0 check (buffer >= 0),
  price text not null,
  summary text not null,
  for_whom text not null,
  recovery text not null,
  effects text not null,
  note text not null,
  needs_assessment boolean not null default false,
  active boolean not null default true,
  sort int not null default 0
);

create table if not exists staff_services (
  staff_id int not null references staff,
  service_id text not null references services,
  primary key (staff_id, service_id)
);

create table if not exists shifts (
  staff_id int not null references staff,
  weekday int not null check (weekday between 0 and 6),
  start_min int not null,
  end_min int not null,
  check (end_min > start_min),
  primary key (staff_id, weekday, start_min)
);

create table if not exists closures (
  id int generated always as identity primary key,
  day date not null,
  staff_id int references staff,
  reason text not null default ''
);
create unique index if not exists closures_once on closures (day, coalesce(staff_id, 0));

create table if not exists appointments (
  id uuid primary key,
  staff_id int not null references staff,
  service_id text not null references services,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  blocked_until timestamptz not null,
  status text not null check (status in ('requested', 'confirmed', 'cancelled')),
  source text not null check (source in ('assistant', 'site', 'reception')),
  name text not null,
  phone text not null,
  token_hash text unique,
  version int not null default 1,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at and blocked_until >= ends_at),
  -- One person cannot be in two rooms. The database holds this rule, so two requests at the same
  -- moment cannot break it. int4range is a way to compare the id without the btree_gist extension.
  constraint no_double_booking exclude using gist (
    int4range(staff_id, staff_id, '[]') with &&,
    tstzrange(starts_at, blocked_until) with &&
  ) where (status <> 'cancelled')
);
create index if not exists appointments_start on appointments (starts_at);

create table if not exists callbacks (
  id uuid primary key,
  name text not null,
  phone text not null,
  status text not null default 'open' check (status in ('open', 'done')),
  source text not null check (source in ('assistant', 'site')),
  created_at timestamptz not null default now()
);

create table if not exists answers (
  id int generated always as identity primary key,
  question text not null,
  answer text not null,
  updated_at timestamptz not null default now()
);

-- What patients asked and the assistant could not answer. No name, no phone, no conversation.
create table if not exists questions (
  id int generated always as identity primary key,
  text text not null,
  key text not null unique,
  times int not null default 1,
  status text not null default 'open' check (status in ('open', 'answered', 'dismissed')),
  last_at timestamptz not null default now()
);

create table if not exists rate_limits (
  key text primary key,
  hits int not null,
  expires_at timestamptz not null
);
`;
