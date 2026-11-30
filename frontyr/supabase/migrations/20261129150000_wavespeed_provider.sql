-- Video jobs can also run on WaveSpeed (Seedance 2.0, Wan 3.0).
alter table public.video_jobs drop constraint if exists video_jobs_provider_check;
alter table public.video_jobs add constraint video_jobs_provider_check check (provider in ('minimax', 'replicate', 'wavespeed'));
