\set ON_ERROR_STOP on
begin;

-- The rules for one shift, weekly limits, overlaps and pay, in the one list both
-- copies of them are held to: src/lib/shared-rules.test.ts reads it out of this
-- file and expects the same answers from limit-check.ts and earnings.ts.
--
-- A case puts `saved` in place without limits, sets the limits, then adds `shift`
-- or, with `edits`, changes that saved shift into it. It ends with the rule it is
-- `refused` under or with its `pay`: gross, tax, deductions, net. `breaks` holds
-- first day, last day and limit. A shift's fourth value is its unpaid break in
-- minutes. `rateNow` is a raise after the saved shifts.
grant usage on schema auth to authenticated;
insert into auth.users(id,email) values ('43000000-0000-4000-8000-000000000001','shared-rules@example.com');
insert into public.legal_acceptances(user_id,version) values ('43000000-0000-4000-8000-000000000001','2026-12-13.1');
create temp table shared_rules (codes jsonb, cases jsonb) on commit drop;
grant select on shared_rules to authenticated;
insert into shared_rules values ($codes$
{"global-limit":"SH001","job-limit":"SH002","bad-span":"SH003","bad-break":"SH006","not-your-job":"SH004","over-100-percent":"SH005","row-limit":"SH010","duplicate":"23505","overlap":"23P01"}
$codes$, $cases$
[
  {"name":"up to the limit exactly","timeZone":"America/Chicago","weekStartsOn":0,"limit":1200,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]},"shop":{"rate":1111,"tax":777,"deductions":[333,1,1000]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"],["shop","2027-01-13T15:00:00Z","2027-01-13T21:00:00Z"]],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T19:00:00Z"],"pay":[6148,646,123,5379]},
  {"name":"one minute past the limit","timeZone":"America/Chicago","weekStartsOn":0,"limit":1200,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]},"shop":{"rate":1111,"tax":777,"deductions":[333,1,1000]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"],["shop","2027-01-13T15:00:00Z","2027-01-13T21:00:00Z"]],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T19:01:00Z"],"refused":"global-limit"},
  {"name":"up to the job's limit exactly","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75],"limit":840},"shop":{"rate":1111,"tax":777,"deductions":[333,1,1000]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"],["shop","2027-01-13T15:00:00Z","2027-01-13T21:00:00Z"]],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T19:00:00Z"],"pay":[6148,646,123,5379]},
  {"name":"one minute past the job's limit","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75],"limit":840},"shop":{"rate":1111,"tax":777,"deductions":[333,1,1000]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"],["shop","2027-01-13T15:00:00Z","2027-01-13T21:00:00Z"]],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T19:01:00Z"],"refused":"job-limit"},
  {"name":"past both limits is told as the overall one","timeZone":"America/Chicago","weekStartsOn":0,"limit":1000,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75],"limit":690},"shop":{"rate":1111,"tax":777,"deductions":[333,1,1000]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"],["shop","2027-01-13T15:00:00Z","2027-01-13T21:00:00Z"]],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T19:00:00Z"],"refused":"global-limit"},
  {"name":"another job's hours leave this job's limit alone","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75],"limit":600},"shop":{"rate":1111,"tax":777,"deductions":[333,1,1000],"limit":400}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"shift":["shop","2027-01-13T15:00:00Z","2027-01-13T21:00:00Z"],"pay":[6666,518,890,5258]},
  {"name":"no limits, 24 hours","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-15T15:00:00Z"],"pay":[36888,3873,738,32277]},
  {"name":"an archived job's hours still count","timeZone":"America/Chicago","weekStartsOn":0,"limit":900,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]},"shop":{"rate":1537,"tax":1050,"deductions":[125,75],"archived":true}},"saved":[["shop","2027-01-13T15:00:00Z","2027-01-13T21:00:00Z"]],"shift":["desk","2027-01-14T15:00:00Z","2027-01-15T00:01:00Z"],"refused":"global-limit"},
  {"name":"over the week's first midnight, each week counts its own part","timeZone":"America/Chicago","weekStartsOn":0,"limit":240,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-17T04:00:00Z","2027-01-17T10:00:00Z"],"pay":[9222,968,184,8070]},
  {"name":"over the week's first midnight into a full week","timeZone":"America/Chicago","weekStartsOn":0,"limit":240,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-18T15:00:00Z","2027-01-18T15:01:00Z"]],"shift":["desk","2027-01-17T04:00:00Z","2027-01-17T10:00:00Z"],"refused":"global-limit"},
  {"name":"weeks that start on Monday: Sunday belongs to the week before","timeZone":"America/Chicago","weekStartsOn":1,"limit":600,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"shift":["desk","2027-01-10T15:00:00Z","2027-01-10T16:00:00Z"],"pay":[1537,161,31,1345]},
  {"name":"weeks that start on Sunday: the same Sunday is in Monday's week","timeZone":"America/Chicago","weekStartsOn":0,"limit":600,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"shift":["desk","2027-01-10T15:00:00Z","2027-01-10T16:00:00Z"],"refused":"global-limit"},
  {"name":"weeks that start on Saturday: Saturday opens the week","timeZone":"America/Chicago","weekStartsOn":6,"limit":600,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"shift":["desk","2027-01-09T15:00:00Z","2027-01-09T16:00:00Z"],"refused":"global-limit"},
  {"name":"a break period with a higher limit","timeZone":"America/Chicago","weekStartsOn":0,"limit":600,"breaks":[["2027-01-10","2027-01-16",2400]],"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"shift":["desk","2027-01-14T15:00:00Z","2027-01-15T01:00:00Z"],"pay":[15370,1614,307,13449]},
  {"name":"a break period with a lower limit","timeZone":"America/Chicago","weekStartsOn":0,"limit":2400,"breaks":[["2027-01-10","2027-01-16",600]],"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T15:01:00Z"],"refused":"global-limit"},
  {"name":"a break period limits a week that has no other limit","timeZone":"America/Chicago","weekStartsOn":0,"breaks":[["2027-01-10","2027-01-16",600]],"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T15:01:00Z"],"refused":"global-limit"},
  {"name":"a break period that starts after the week does leaves the week alone","timeZone":"America/Chicago","weekStartsOn":0,"limit":600,"breaks":[["2027-01-11","2027-01-31",2400]],"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T15:01:00Z"],"refused":"global-limit"},
  {"name":"a break period that holds the week's first day covers all of it","timeZone":"America/Chicago","weekStartsOn":0,"limit":600,"breaks":[["2027-01-01","2027-01-10",2400]],"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"shift":["desk","2027-01-14T15:00:00Z","2027-01-15T01:00:00Z"],"pay":[15370,1614,307,13449]},
  {"name":"a job's limit holds inside a break period too","timeZone":"America/Chicago","weekStartsOn":0,"limit":600,"breaks":[["2027-01-10","2027-01-16",2400]],"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75],"limit":600},"shop":{"rate":1111,"tax":777,"deductions":[333,1,1000]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T15:01:00Z"],"refused":"job-limit"},
  {"name":"under half a minute is rounded away","timeZone":"America/Chicago","weekStartsOn":0,"limit":60,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T16:00:29.999Z"],"pay":[1537,161,31,1345]},
  {"name":"half a minute counts as one","timeZone":"America/Chicago","weekStartsOn":0,"limit":60,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T16:00:30Z"],"refused":"global-limit"},
  {"name":"saved shifts are rounded one by one","timeZone":"America/Chicago","weekStartsOn":0,"limit":23,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-11T15:10:30Z"],["desk","2027-01-12T15:00:00Z","2027-01-12T15:10:30Z"]],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T15:02:00Z"],"refused":"global-limit"},
  {"name":"the night the clocks go forward counts the hours that pass","timeZone":"America/Chicago","weekStartsOn":0,"limit":420,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-03-14T04:00:00Z","2027-03-14T11:00:00Z"],"pay":[10759,1130,215,9414]},
  {"name":"the night the clocks go back counts the hour twice","timeZone":"America/Chicago","weekStartsOn":0,"limit":420,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2026-11-01T05:00:00Z","2026-11-01T12:01:00Z"],"refused":"global-limit"},
  {"name":"the clocks skip the week's first midnight","timeZone":"America/Santiago","weekStartsOn":0,"limit":180,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2026-09-07T12:00:00Z","2026-09-07T13:00:00Z"]],"shift":["desk","2026-09-06T01:00:00Z","2026-09-06T06:00:00Z"],"pay":[7685,807,154,6724]},
  {"name":"the clocks skip the week's first midnight, one minute more","timeZone":"America/Santiago","weekStartsOn":0,"limit":180,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2026-09-07T12:00:00Z","2026-09-07T13:00:00Z"]],"shift":["desk","2026-09-06T01:00:00Z","2026-09-06T06:01:00Z"],"refused":"global-limit"},
  {"name":"the week's first midnight comes twice, and the week starts at the second","timeZone":"America/Havana","weekStartsOn":0,"limit":300,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2020-11-01T00:00:00Z","2020-11-01T08:00:00Z"],"pay":[12296,1291,246,10759]},
  {"name":"the week's first midnight comes twice, one minute more before it","timeZone":"America/Havana","weekStartsOn":0,"limit":300,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2020-10-31T23:59:00Z","2020-11-01T08:00:00Z"],"refused":"global-limit"},
  {"name":"a zone 45 minutes off the hour","timeZone":"Asia/Kathmandu","weekStartsOn":0,"limit":60,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-09T17:15:00Z","2027-01-09T19:15:00Z"],"pay":[3074,323,61,2690]},
  {"name":"clocks that move by half an hour","timeZone":"Australia/Lord_Howe","weekStartsOn":0,"limit":480,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-04-03T13:00:00Z","2027-04-03T21:01:00Z"],"refused":"global-limit"},
  {"name":"the same times again in a week over its limit","timeZone":"America/Chicago","weekStartsOn":0,"limit":300,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"edits":0,"shift":["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"],"pay":[15370,1614,307,13449]},
  {"name":"a shorter shift in a week over its limit","timeZone":"America/Chicago","weekStartsOn":0,"limit":300,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"edits":0,"shift":["desk","2027-01-11T15:00:00Z","2027-01-12T00:00:00Z"],"pay":[13833,1452,277,12104]},
  {"name":"a minute longer in a week over its limit","timeZone":"America/Chicago","weekStartsOn":0,"limit":300,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"edits":0,"shift":["desk","2027-01-11T15:00:00Z","2027-01-12T01:01:00Z"],"refused":"global-limit"},
  {"name":"the same hours under a job that is full","timeZone":"America/Chicago","weekStartsOn":0,"limit":300,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]},"shop":{"rate":1111,"tax":777,"deductions":[333,1,1000],"limit":540}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"edits":0,"shift":["shop","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"],"refused":"job-limit"},
  {"name":"moved into a week that is full","timeZone":"America/Chicago","weekStartsOn":0,"limit":600,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"],["desk","2027-01-18T15:00:00Z","2027-01-18T16:00:00Z"]],"edits":1,"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T16:00:00Z"],"refused":"global-limit"},
  {"name":"moved so that it overlaps only where it was","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"edits":0,"shift":["desk","2027-01-11T16:00:00Z","2027-01-12T02:00:00Z"],"pay":[15370,1614,307,13449]},
  {"name":"no time at all","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T15:00:00Z"],"refused":"bad-span"},
  {"name":"an end before the start","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T14:00:00Z"],"refused":"bad-span"},
  {"name":"a second over 24 hours","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-15T15:00:01Z"],"refused":"bad-span"},
  {"name":"a minute over another job's shift","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]},"shop":{"rate":1111,"tax":777,"deductions":[333,1,1000]}},"saved":[["shop","2027-01-13T15:00:00Z","2027-01-13T21:00:00Z"]],"shift":["desk","2027-01-13T20:59:00Z","2027-01-13T22:00:00Z"],"refused":"overlap"},
  {"name":"back to back","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]},"shop":{"rate":1111,"tax":777,"deductions":[333,1,1000]}},"saved":[["shop","2027-01-13T15:00:00Z","2027-01-13T21:00:00Z"]],"shift":["desk","2027-01-13T21:00:00Z","2027-01-13T22:00:00Z"],"pay":[1537,161,31,1345]},
  {"name":"the same shift twice","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"shift":["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"],"refused":"duplicate"},
  {"name":"the same times at another job","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]},"shop":{"rate":1111,"tax":777,"deductions":[333,1,1000]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"shift":["shop","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"],"refused":"overlap"},
  {"name":"an overlap that is also past the limit is told as the limit","timeZone":"America/Chicago","weekStartsOn":0,"limit":600,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"shift":["desk","2027-01-12T00:00:00Z","2027-01-12T02:00:00Z"],"refused":"global-limit"},
  {"name":"pay: half a cent rounds up","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":90,"tax":5000,"deductions":[]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T15:01:00Z"],"pay":[2,1,0,1]},
  {"name":"pay: each deduction rounds by itself","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1000,"tax":0,"deductions":[5,5,5,5]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T16:00:00Z"],"pay":[1000,0,4,996]},
  {"name":"pay: tax and deductions at 100% never go below zero","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":60,"tax":5000,"deductions":[2500,2500]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T15:01:00Z"],"pay":[1,1,0,0]},
  {"name":"pay: a part of a minute is not paid","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T15:59:59.999Z"],"pay":[1511,159,30,1322]},
  {"name":"pay: an unpaid job","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":0,"tax":1050,"deductions":[125]}},"saved":[],"shift":["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"],"pay":[0,0,0,0]},
  {"name":"pay: a raise leaves a shift that is only edited at its old rate","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75],"rateNow":9900}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"edits":0,"shift":["desk","2027-01-11T15:00:00Z","2027-01-11T20:07:00Z"],"pay":[7864,826,157,6881]},
  {"name":"pay: moved to another job, it takes that job's","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]},"shop":{"rate":1111,"tax":777,"deductions":[333,1,1000]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"edits":0,"shift":["shop","2027-01-11T15:00:00Z","2027-01-11T20:07:00Z"],"pay":[5685,442,759,4484]},
  {"name":"an unpaid break is neither paid nor counted","timeZone":"America/Chicago","weekStartsOn":0,"limit":480,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T23:30:00Z",30],"pay":[12296,1291,246,10759]},
  {"name":"one minute past the limit without the unpaid break","timeZone":"America/Chicago","weekStartsOn":0,"limit":480,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T23:31:00Z",30],"refused":"global-limit"},
  {"name":"saved shifts count without their unpaid breaks","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75],"limit":900}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z",60]],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T21:45:00Z",45],"pay":[9222,968,184,8070]},
  {"name":"saved shifts without their unpaid breaks, one minute past the job's limit","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75],"limit":900}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z",60]],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T21:46:00Z",45],"refused":"job-limit"},
  {"name":"an unpaid break on an overnight shift comes off the week it falls in","timeZone":"America/Chicago","weekStartsOn":0,"limit":180,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-17T04:00:00Z","2027-01-17T10:00:00Z",60],"pay":[7685,807,154,6724]},
  {"name":"an unpaid break on an overnight shift, one minute more in the week it falls in","timeZone":"America/Chicago","weekStartsOn":0,"limit":180,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-18T15:00:00Z","2027-01-18T15:01:00Z"]],"shift":["desk","2027-01-17T04:00:00Z","2027-01-17T10:00:00Z",60],"refused":"global-limit"},
  {"name":"an unpaid break over the week's first midnight comes off both weeks","timeZone":"America/Chicago","weekStartsOn":0,"limit":150,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-17T03:00:00Z","2027-01-17T09:00:00Z",60],"pay":[7685,807,154,6724]},
  {"name":"an unpaid break over the week's first midnight, one minute more before it","timeZone":"America/Chicago","weekStartsOn":0,"limit":150,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-14T15:00:00Z","2027-01-14T15:01:00Z"]],"shift":["desk","2027-01-17T03:00:00Z","2027-01-17T09:00:00Z",60],"refused":"global-limit"},
  {"name":"the middle of an odd number of minutes: the unpaid break starts on the earlier one","timeZone":"America/Chicago","weekStartsOn":0,"limit":136,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-17T03:29:00Z","2027-01-17T08:30:00Z",30],"pay":[6942,729,139,6074]},
  {"name":"the middle of an odd number of minutes, one minute less room","timeZone":"America/Chicago","weekStartsOn":0,"limit":135,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-17T03:29:00Z","2027-01-17T08:30:00Z",30],"refused":"global-limit"},
  {"name":"an unpaid break the night the clocks go forward","timeZone":"America/Chicago","weekStartsOn":0,"limit":270,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-03-14T04:00:00Z","2027-03-14T11:00:00Z",30],"pay":[9991,1049,200,8742]},
  {"name":"an unpaid break the night the clocks go back","timeZone":"America/Chicago","weekStartsOn":0,"limit":360,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2026-11-01T05:00:00Z","2026-11-01T12:00:00Z",60],"pay":[9222,968,184,8070]},
  {"name":"an unpaid break the night the clocks go back, one minute more","timeZone":"America/Chicago","weekStartsOn":0,"limit":360,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2026-11-01T05:00:00Z","2026-11-01T12:01:00Z",60],"refused":"global-limit"},
  {"name":"an unpaid break before a first midnight that the clocks skip","timeZone":"America/Santiago","weekStartsOn":0,"limit":180,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2026-09-07T12:00:00Z","2026-09-07T13:00:00Z",0]],"shift":["desk","2026-09-06T01:00:00Z","2026-09-06T06:00:00Z",60],"pay":[6148,646,123,5379]},
  {"name":"an unpaid break in a break period","timeZone":"America/Chicago","weekStartsOn":0,"limit":1200,"breaks":[["2027-01-10","2027-01-16",480]],"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T23:30:00Z",30],"pay":[12296,1291,246,10759]},
  {"name":"an unpaid break as long as the shift","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T15:30:00Z",30],"refused":"bad-break"},
  {"name":"an unpaid break longer than the shift","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T15:20:00Z",30],"refused":"bad-break"},
  {"name":"a minute longer than its unpaid break","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T15:31:00Z",30],"pay":[26,3,0,23]},
  {"name":"a second longer than its unpaid break: nothing is paid","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T15:30:01Z",30],"pay":[0,0,0,0]},
  {"name":"over 24 hours is told before the unpaid break is","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-15T15:00:01Z",60],"refused":"bad-span"},
  {"name":"half a minute counts as one after an unpaid break too","timeZone":"America/Chicago","weekStartsOn":0,"limit":30,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T16:00:30Z",30],"refused":"global-limit"},
  {"name":"under half a minute is rounded away after an unpaid break too","timeZone":"America/Chicago","weekStartsOn":0,"limit":30,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[],"shift":["desk","2027-01-14T15:00:00Z","2027-01-14T16:00:29.999Z",30],"pay":[769,81,16,672]},
  {"name":"a shift in another one's unpaid break still overlaps it","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]},"shop":{"rate":1111,"tax":777,"deductions":[333,1,1000]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z",60]],"shift":["shop","2027-01-11T19:35:00Z","2027-01-11T20:05:00Z"],"refused":"overlap"},
  {"name":"the same times with another unpaid break are the same shift","timeZone":"America/Chicago","weekStartsOn":0,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z",60]],"shift":["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z",30],"refused":"duplicate"},
  {"name":"taking the unpaid break off a shift in a full week","timeZone":"America/Chicago","weekStartsOn":0,"limit":540,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z",60]],"edits":0,"shift":["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"],"refused":"global-limit"},
  {"name":"an unpaid break added to a shift in a week over its limit","timeZone":"America/Chicago","weekStartsOn":0,"limit":300,"jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"saved":[["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z"]],"edits":0,"shift":["desk","2027-01-11T15:00:00Z","2027-01-12T01:00:00Z",15],"pay":[14986,1574,299,13113]}
]
$cases$);

do $$
declare
  me constant uuid := '43000000-0000-4000-8000-000000000001';
  codes jsonb;
  c jsonb;
  job record;
  item jsonb;
  ids jsonb;
  saved uuid[];
  job_id uuid;
  target uuid;
  got jsonb;
  expected jsonb;
  problem record;
  played integer := 0;
begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', me::text, true);
  select shared_rules.codes into codes from shared_rules;

  for c in select jsonb_array_elements(cases) from shared_rules loop
    update public.profiles set time_zone = c->>'timeZone', week_starts_on = (c->>'weekStartsOn')::integer, global_weekly_limit_minutes = null where id = me;
    ids := '{}';
    for job in select key as name, value as v from jsonb_each(c->'jobs') loop
      insert into public.jobs (user_id, name, hourly_rate_cents, tax_rate_basis_points)
        values (me, job.name, (job.v->>'rate')::integer, (job.v->>'tax')::integer) returning id into job_id;
      insert into public.job_deductions (job_id, name, rate_basis_points)
        select job_id, 'Deduction', rate::integer from jsonb_array_elements_text(job.v->'deductions') rate;
      ids := ids || jsonb_build_object(job.name, job_id);
    end loop;
    saved := '{}';
    for item in select jsonb_array_elements(c->'saved') loop
      insert into public.shifts (user_id, job_id, starts_at, ends_at, unpaid_break_minutes)
        values (me, (ids->>(item->>0))::uuid, (item->>1)::timestamptz, (item->>2)::timestamptz, coalesce((item->>3)::smallint, 0)) returning id into target;
      saved := saved || target;
    end loop;
    for job in select key as name, value as v from jsonb_each(c->'jobs') loop
      update public.jobs set weekly_limit_minutes = (job.v->>'limit')::integer,
          hourly_rate_cents = coalesce((job.v->>'rateNow')::integer, hourly_rate_cents),
          archived_at = case when job.v ? 'archived' then now() end
        where id = (ids->>job.name)::uuid;
    end loop;
    insert into public.break_periods (user_id, start_date, end_date, weekly_limit_minutes)
      select me, (period->>0)::date, (period->>1)::date, (period->>2)::integer from jsonb_array_elements(coalesce(c->'breaks', '[]')) period;
    update public.profiles set global_weekly_limit_minutes = (c->>'limit')::integer where id = me;

    item := c->'shift';
    begin
      if c ? 'edits' then
        update public.shifts set job_id = (ids->>(item->>0))::uuid, starts_at = (item->>1)::timestamptz, ends_at = (item->>2)::timestamptz, unpaid_break_minutes = coalesce((item->>3)::smallint, 0)
          where id = saved[(c->>'edits')::integer + 1]
          returning jsonb_build_array(gross_cents, tax_cents, deduction_cents, net_cents) into strict got;
      else
        insert into public.shifts (user_id, job_id, starts_at, ends_at, unpaid_break_minutes)
          values (me, (ids->>(item->>0))::uuid, (item->>1)::timestamptz, (item->>2)::timestamptz, coalesce((item->>3)::smallint, 0))
          returning jsonb_build_array(gross_cents, tax_cents, deduction_cents, net_cents) into strict got;
      end if;
    exception when others then
      got := to_jsonb(sqlstate);
    end;
    expected := coalesce(c->'pay', codes->(c->>'refused'));
    if got is distinct from expected then
      raise exception '%: expected %, got %', c->>'name', expected, got;
    end if;
    delete from public.shifts where user_id = me;
    delete from public.break_periods where user_id = me;
    delete from public.jobs where user_id = me;
    played := played + 1;
  end loop;
  if played < 75 then raise exception 'only % cases were played', played; end if;
  raise notice 'shared rules: % cases end the same way in the app and in the database', played;

  -- The codes no case above ends with, and the words that go with each. An app
  -- from before the codes goes by the words, so they stay as they are.
  insert into public.jobs (id, user_id, name, hourly_rate_cents, tax_rate_basis_points)
    values ('43000000-0000-4000-8000-0000000000a1', me, 'Desk', 1000, 5000);
  for problem in select * from (values
    ('SH001', 'This shift exceeds your global weekly limit.',
      $q$update public.profiles set global_weekly_limit_minutes = 60; insert into public.shifts (user_id, job_id, starts_at, ends_at) values (auth.uid(), '43000000-0000-4000-8000-0000000000a1', '2027-01-14 15:00+00', '2027-01-14 16:01+00')$q$),
    ('SH002', 'This shift exceeds the job weekly limit.',
      $q$update public.jobs set weekly_limit_minutes = 60; insert into public.shifts (user_id, job_id, starts_at, ends_at) values (auth.uid(), '43000000-0000-4000-8000-0000000000a1', '2027-01-14 15:00+00', '2027-01-14 16:01+00')$q$),
    ('SH003', 'A shift must be longer than zero and no more than 24 hours.',
      $q$insert into public.shifts (user_id, job_id, starts_at, ends_at) values (auth.uid(), '43000000-0000-4000-8000-0000000000a1', '2027-01-14 15:00+00', '2027-01-14 15:00+00')$q$),
    ('SH004', 'A shift must belong to one of your jobs.',
      $q$insert into public.shifts (user_id, job_id, starts_at, ends_at) values (auth.uid(), '43000000-0000-4000-8000-0000000000ff', '2027-01-14 15:00+00', '2027-01-14 16:00+00')$q$),
    ('SH005', 'Tax and deductions together cannot exceed 100%.',
      $q$insert into public.job_deductions (job_id, name, rate_basis_points) values ('43000000-0000-4000-8000-0000000000a1', 'Too much', 5001)$q$),
    ('SH005', 'Tax and deductions together cannot exceed 100%.',
      $q$insert into public.job_deductions (job_id, name, rate_basis_points) values ('43000000-0000-4000-8000-0000000000a1', 'Half', 5000); update public.jobs set tax_rate_basis_points = 5001$q$),
    ('SH006', 'The unpaid break must be shorter than the shift.',
      $q$insert into public.shifts (user_id, job_id, starts_at, ends_at, unpaid_break_minutes) values (auth.uid(), '43000000-0000-4000-8000-0000000000a1', '2027-01-14 15:00+00', '2027-01-14 15:30+00', 30)$q$),
    ('SH010', 'A job can have up to 20 deductions.',
      $q$insert into public.job_deductions (job_id, name, rate_basis_points) select '43000000-0000-4000-8000-0000000000a1', 'Many', 1 from generate_series(1, 21)$q$)
  ) as rule(code, words, statement) loop
    begin
      execute problem.statement;
      raise exception 'not refused' using errcode = 'P0099';
    exception when others then
      if sqlstate <> problem.code or sqlerrm <> problem.words then
        raise exception 'expected % "%", got % "%"', problem.code, problem.words, sqlstate, sqlerrm;
      end if;
    end;
  end loop;
  raise notice 'refusals: each rule has a code of its own and the words it always had';
end;
$$;

rollback;
