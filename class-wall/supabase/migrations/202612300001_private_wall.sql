create table public.boards(id uuid primary key default gen_random_uuid(),title text not null,invite uuid not null unique default gen_random_uuid(),admin uuid not null unique default gen_random_uuid(),closed boolean default false);
create table public.sections(id uuid primary key default gen_random_uuid(),board_id uuid not null references public.boards,title text not null,position integer not null,unique(board_id,id));
create table public.cards(id uuid primary key default gen_random_uuid(),board_id uuid not null,section_id uuid not null,foreign key(board_id,section_id) references public.sections(board_id,id) on delete restrict,author_id text not null,author_name text not null,title text,content text,color text,position integer not null,created_at timestamptz default now(),image_url text,attachment text,filename text);
create table public.card_likes(card_id uuid references public.cards on delete cascade,client_id text,board_id uuid references public.boards, primary key(card_id,client_id));
alter table public.boards enable row level security;
alter table public.sections enable row level security;
alter table public.cards enable row level security;
alter table public.card_likes enable row level security;
revoke all on public.boards,public.sections,public.cards,public.card_likes from public,anon,authenticated;
grant all on public.boards,public.sections,public.cards,public.card_likes to service_role;
insert into storage.buckets(id,name,public,file_size_limit) values ('class-files','class-files',false,41943040);
with b as (insert into public.boards(title) values('우리 반 일본어 담벼락') returning id)
insert into public.sections(board_id,title,position) select id,t,n from b cross join (values ('수업 안내',0),('우리들의 자료',1),('질문과 감상',2)) v(t,n);