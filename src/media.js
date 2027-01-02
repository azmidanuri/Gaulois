import './media.css'

const AGE_GROUPS = ['U8','U9','U10','U11','U12','U15']

export function initMediaPortal({supabase,root,getUser,getProfile,getVisiblePlayers,getTeams,canManage,header,backButton,icon,esc,showMessage}) {
  let fixtures=[], photos=[], videos=[], selectedAgeGroup='all', selectedFixtureId='', photoAgeGroup='', photoFixtureId='', videoDriveAgeGroup='', videoDriveFixtureId='', activeType='all', editingVideo=null, loading=false, selectedYear='', selectedCompetition='', browserAgeGroup='', browserTeam='', selectedSeason=''
  const isAdmin=()=>getProfile()?.role==='admin'
  const canEdit=()=>Boolean(canManage?.())
  const groupOf=value=>{const s=String(value||'').trim().toUpperCase();if(s==='8B')return 'U8';const m=s.match(/^(U(?:8|9|10|11|12|15))(?:\b|[\s_-])/);return m?m[1]:(AGE_GROUPS.includes(s)?s:'')};
  const allowedGroups=()=>isAdmin()?AGE_GROUPS:[...new Set((getVisiblePlayers?.()||[]).map(p=>groupOf(p.age_group)).filter(Boolean))];
  const allowedTeams=()=>isAdmin()?(getTeams?.()||[]).filter(t=>t.is_active!==false).map(t=>t.name):[...new Set((getVisiblePlayers?.()||[]).map(p=>p.age_group).filter(Boolean))];
  const teamLabel=f=>String(f.age_group||'Team not assigned').trim();
  const fixtureLabel=f=>{const d=f.fixture_date?new Date(f.fixture_date+'T00:00:00').toLocaleDateString('en-SG',{day:'numeric',month:'short',year:'numeric'}):'Date TBC';return `${f.age_group} · ${d} · Gaulois Aerion Academy vs ${f.opponent}`}
  const fixtureFor=id=>fixtures.find(f=>String(f.id)===String(id))
  const videoAge=v=>v.age_group||v.team_name||''
  const ageOptions=()=>['<option value="all">All age groups</option>',...AGE_GROUPS.filter(g=>allowedGroups().includes(g)).map(g=>`<option value="${g}" ${selectedAgeGroup===g?'selected':''}>${g}</option>`)].join('')
  const uploadAgeOptions=(selected='')=>['<option value="">Select age group</option>',...AGE_GROUPS.filter(g=>allowedGroups().includes(g)).map(g=>`<option value="${g}" ${selected===g?'selected':''}>${g}</option>`)].join('')

  async function loadFixtures(){
    let q=supabase.from('fixtures').select('id,age_group,opponent,fixture_date,home_away,home_score,away_score,competition,syl_competition_id,round,is_published').order('fixture_date',{ascending:false})
    if(!isAdmin()) q=q.eq('is_published',true)
    const {data,error}=await q;if(error)throw error
    const groups=new Set(allowedGroups()),teams=new Set(allowedTeams())
    fixtures=(data||[]).filter(f=>groups.has(groupOf(f.age_group))&&(isAdmin()||teams.has(f.age_group)))
    if(selectedFixtureId&&!fixtures.some(f=>String(f.id)===String(selectedFixtureId)))selectedFixtureId=''
    const selected=fixtureFor(selectedFixtureId)
    if(selected){photoAgeGroup=groupOf(selected.age_group);photoFixtureId=String(selected.id)}
    if(photoFixtureId&&!fixtures.some(f=>String(f.id)===String(photoFixtureId)))photoFixtureId=''
  }
  async function getPhotoImageUrl(assetId){
    const {data,error}=await supabase.functions.invoke('u12-drive-media',{body:{action:'image-token',asset_id:assetId}})
    if(error||data?.error||!data?.image_url)return null
    try{
      const signedUrl=new URL(data.image_url),token=signedUrl.searchParams.get('token')
      return token?'https://gaulois-cache.gaulois.workers.dev/image?token='+encodeURIComponent(token):null
    }catch{return null}
  }
  async function loadPhotos(){
    let q=supabase.from('media_assets').select('id,fixture_id,player_id,title,description,mime_type,is_published,recorded_on,created_at,fixtures(opponent,fixture_date,age_group,home_score,away_score)').order('created_at',{ascending:false})
    if(selectedFixtureId&&!isAdmin())q=q.eq('fixture_id',selectedFixtureId)
    const {data,error}=await q;if(error)throw error
    const rows=(data||[]).filter(a=>a.fixtures&&allowedGroups().includes(groupOf(a.fixtures.age_group))&&(isAdmin()||allowedTeams().includes(a.fixtures.age_group))&&(isAdmin()||selectedAgeGroup==='all'||groupOf(a.fixtures.age_group)===selectedAgeGroup))
    photos=await Promise.all(rows.map(async a=>({...a,imageUrl:await getPhotoImageUrl(a.id)})))
  }
  async function loadVideos(){
    const {data,error}=await supabase.from('videos').select('*').order('recorded_on',{ascending:false}).order('created_at',{ascending:false})
    if(error)throw error
    const groups=new Set(allowedGroups())
    const visible=(data||[]).filter(v=>groups.has(groupOf(videoAge(v)))&&(isAdmin()||(allowedTeams().includes(fixtureFor(v.fixture_id)?.age_group)))&&(isAdmin()||selectedAgeGroup==='all'||groupOf(videoAge(v))===selectedAgeGroup)&&(!selectedFixtureId||isAdmin()||String(v.fixture_id||'')===String(selectedFixtureId)));
    videos=await Promise.all(visible.map(async v=>{
      if(!v.drive_file_id)return v;
      const {data:tokenData,error:tokenError}=await supabase.functions.invoke('u12-drive-media',{body:{action:'video-token',video_id:v.id}});
      return {...v,playbackUrl:tokenError||tokenData?.error?null:tokenData?.video_url||null};
    }))
  }
  async function loadAll(){await loadFixtures();await Promise.all([loadPhotos(),loadVideos()])}
  function fixtureOptions(group='',selected=''){return fixtures.filter(f=>!group||groupOf(f.age_group)===group).map(f=>`<option value="${esc(f.id)}" ${String(f.id)===String(selected)?'selected':''}>${esc(fixtureLabel(f))}</option>`).join('')}
  function videoForm(){
    if(!canEdit())return ''
    const v=editingVideo||{},fid=v.fixture_id||'',linkedFixture=fixtureFor(fid),group=v.age_group||v.team_name||linkedFixture?.age_group||(selectedAgeGroup!=='all'?selectedAgeGroup:'')
    return `<details class="media-admin-panel media-collapsible-panel" ${editingVideo?'open':''}>
      <summary>${editingVideo?'Edit existing video':'Add a Veo video'}</summary>
      <div class="media-panel-heading"><div><p>Existing Veo links can be assigned to an age group and matchday without uploading again.</p></div>${editingVideo?'<button type="button" class="secondary-btn" data-media-action="cancel-video">Cancel</button>':''}</div>
      <form id="media-video-form">
        <label>Video title<input name="title" maxlength="120" required value="${esc(v.title||'')}" placeholder="e.g. U12 vs Geylang International"></label>
        <div class="media-form-grid">
          <label>Age group<select id="media-video-age" name="age_group" required><option value="">Select age group</option>${AGE_GROUPS.filter(g=>isAdmin()||allowedGroups().includes(g)).map(g=>`<option value="${g}" ${g===group?'selected':''}>${g}</option>`).join('')}</select></label>
          <label>Matchday / fixture<select id="media-video-fixture" name="fixture_id" required ${group?'':'disabled'}><option value="">${group?'Select fixture':'Select age group first'}</option>${fixtureOptions(group,fid)}</select></label>
          <label>Video type<select name="video_type"><option value="match" ${(v.video_type||'match')==='match'?'selected':''}>Full match</option><option value="training" ${v.video_type==='training'?'selected':''}>Training</option><option value="clip" ${v.video_type==='clip'?'selected':''}>Highlight / clip</option></select></label>
          <label>Recording date<input name="recorded_on" type="date" required value="${esc(v.recorded_on||'')}"></label>
        </div>
        <label>Veo share link<input name="video_url" type="url" required value="${esc(v.video_url||'')}" placeholder="https://app.veo.co/..."></label>
        <label>Description (optional)<textarea name="description" rows="2" maxlength="1000">${esc(v.description||'')}</textarea></label>
        <label class="video-privacy-confirm"><input type="checkbox" name="privacy_confirmed" required><span>I have checked Veo sharing visibility and academy approval.</span></label>
        <button class="primary-btn" type="submit">${editingVideo?'Save video assignment':'Add video to Media'}</button>
      </form><p class="video-privacy-note"><strong>Privacy:</strong> The portal protects the listing, not the Veo URL. Public Veo links can be forwarded.</p>
    </details>`
  }
  function photoCard(a){
    const f=a.fixtures||{}
    return `<article class="media-card">${a.imageUrl?`<a class="media-image-link" href="${esc(a.imageUrl)}" target="_blank" rel="noopener"><img data-media-photo-id="${esc(a.id)}" data-media-photo-retried="false" src="${esc(a.imageUrl)}" alt="${esc(a.title)}" loading="lazy"></a>`:`<div class="media-image-placeholder">Photo preview unavailable <button class="secondary-btn" data-media-action="retry-photo" data-id="${esc(a.id)}" type="button">Retry preview</button></div>`}
      <div class="media-card-body"><div class="media-meta"><span>${esc(f.age_group||'')}</span><span>${esc(a.recorded_on||'')}</span></div><h3>${esc(a.title)}</h3><p class="media-context">${esc(f.opponent||'Match photo')}</p>${a.description?`<p>${esc(a.description)}</p>`:''}
      ${isAdmin()?`<div class="media-admin-actions"><button class="secondary-btn" data-media-action="toggle-photo" data-id="${esc(a.id)}">${a.is_published?'Hide from parents':'Publish to parents'}</button><button class="delete-btn" data-media-action="remove-photo" data-id="${esc(a.id)}">Remove</button></div>`:''}</div></article>`
  }
  function videoCard(v){
    const f=fixtureFor(v.fixture_id),type=v.video_type==='training'?'Training':v.video_type==='clip'?'Highlight / Clip':'Match';
    const player=v.drive_file_id
      ?(v.playbackUrl?`<video class="media-drive-player" controls playsinline preload="metadata" src="${esc(v.playbackUrl)}">Your browser does not support in-app video playback.</video>`:'<div class="media-video-art"><span>'+icon('video',34)+'</span><small>VIDEO PREVIEW UNAVAILABLE</small></div>')
      :`<a class="media-video-art" href="${esc(v.video_url)}" target="_blank" rel="noopener noreferrer"><span>${icon('video',34)}</span><small>WATCH ON VEO</small></a>`;
    return `<article class="media-card media-video-card">${player}<div class="media-card-body"><div class="media-meta"><span>${esc(videoAge(v))}</span><span>${type}</span></div><h3>${esc(v.title)}</h3><p class="media-context">${esc(f?fixtureLabel(f):'Matchday not assigned yet')}</p><p class="media-context">${esc(v.recorded_on||'')}</p>${v.description?`<p>${esc(v.description)}</p>`:''}
    ${isAdmin()&&v.drive_file_id?`<div class="media-admin-actions"><button class="secondary-btn" data-media-action="toggle-video" data-id="${esc(v.id)}">${v.is_published?'Hide from parents':'Publish to parents'}</button><button class="delete-btn" data-media-action="delete-video" data-id="${esc(v.id)}">Remove from portal</button></div>`:''}
    ${canEdit()&&!v.drive_file_id?`<div class="media-admin-actions"><button class="secondary-btn" data-media-action="edit-video" data-id="${esc(v.id)}">Edit assignment</button><button class="delete-btn" data-media-action="delete-video" data-id="${esc(v.id)}">Delete</button></div>`:''}</div></article>`
  }
  function hierarchyMarkup(){
    const competitionName=f=>{
      const raw=String(f.competition||'').trim(),key=raw.toLowerCase().replace(/[^a-z0-9]/g,'');
      if(f.syl_competition_id||key==='syl'||key.includes('syl')||key.includes('singaporeyouthleague'))return 'SYL';
      if(key==='singacup')return 'SingaCup';
      if(key.includes('maximelitejohor')||key.includes('maximeelitejohor')||key.includes('subwaymaximelitejohor'))return 'Maxime Elite Johor';
      return '';
    };
    const yearOf=f=>f.fixture_date?String(new Date(f.fixture_date+'T00:00:00').getFullYear()):'Year not set';
    const seasonOf=f=>String(f.competition||'').trim()||'Unassigned season';
    const allowedCompetitions=['SYL','SingaCup','Maxime Elite Johor'];
    const relevant=fixtures.filter(f=>allowedCompetitions.includes(competitionName(f)));
    const years=Array.from(new Set(relevant.map(yearOf))).sort((a,b)=>b.localeCompare(a));
    const competitions=allowedCompetitions.filter(x=>relevant.some(f=>competitionName(f)===x&&yearOf(f)===selectedYear));
    const ageGroups=AGE_GROUPS.filter(g=>relevant.some(f=>groupOf(f.age_group)===g&&competitionName(f)===selectedCompetition&&yearOf(f)===selectedYear));
    const ageScoped=relevant.filter(f=>yearOf(f)===selectedYear&&competitionName(f)===selectedCompetition&&groupOf(f.age_group)===browserAgeGroup);
    const teamNames=Array.from(new Set(ageScoped.map(teamLabel))).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'}));
    const scoped=ageScoped.filter(f=>teamLabel(f)===browserTeam);
    const seasons=Array.from(new Set(scoped.map(seasonOf))).sort((a,b)=>a==='Unassigned season'?1:b==='Unassigned season'?-1:a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'}));
    const visible=scoped.filter(f=>seasonOf(f)===selectedSeason);
    const countFor=id=>photos.filter(p=>String(p.fixture_id)===String(id)).length+videos.filter(v=>String(v.fixture_id||'')===String(id)).length;
    const firstPhotoFor=id=>photos.find(p=>String(p.fixture_id)===String(id)&&p.imageUrl)||null;
    const totalFor=fs=>fs.reduce((n,f)=>n+countFor(f.id),0);
    let cards='',heading='',subheading='',step='';
    if(!selectedYear){
      step='STEP 1 OF 6';heading='Choose a year';subheading='Browse academy media by season. Newest years appear first.';
      cards=years.map(y=>{const fs=relevant.filter(f=>yearOf(f)===y);return '<button class="media-browser-card media-year-card" data-media-action="open-year" data-year="'+esc(y)+'"><span class="media-browser-card-top"><span class="media-year-mark">'+esc(y)+'</span><span class="media-browser-total">'+totalFor(fs)+'<small>MEDIA</small></span></span><strong>'+esc(y)+' Season</strong><small>'+fs.length+' match fixtures</small><span class="media-browser-arrow">Browse competitions <span>→</span></span></button>'}).join('');
    }else if(!selectedCompetition){
      step='STEP 2 OF 6';heading='Choose a competition';subheading='Season: '+esc(selectedYear)+'. Select a competition to browse its age groups.';
      cards=competitions.map(x=>{const fs=relevant.filter(f=>competitionName(f)===x&&yearOf(f)===selectedYear);return '<button class="media-browser-card media-competition-card" data-media-action="open-competition" data-competition="'+esc(x)+'"><span class="media-browser-card-top"><span class="media-browser-icon">'+icon('trophy',24)+'</span><span class="media-browser-total">'+totalFor(fs)+'<small>MEDIA</small></span></span><strong>'+esc(x)+'</strong><small>'+fs.length+' match fixtures</small><span class="media-browser-arrow">Browse age groups <span>→</span></span></button>'}).join('');
    }else if(!browserAgeGroup){
      step='STEP 3 OF 6';heading='Choose an age group';subheading=esc(selectedCompetition)+' · '+esc(selectedYear)+'. Select an age group.';
      cards=ageGroups.map(g=>{const fs=relevant.filter(f=>groupOf(f.age_group)===g&&competitionName(f)===selectedCompetition&&yearOf(f)===selectedYear);return '<button class="media-browser-card media-age-card" data-media-action="open-age" data-age="'+g+'"><span class="media-browser-card-top"><span class="media-age-mark">'+g+'</span><span class="media-browser-total">'+totalFor(fs)+'<small>MEDIA</small></span></span><strong>'+g+'</strong><small>'+fs.length+' match fixtures</small><span class="media-browser-arrow">Browse teams <span>→</span></span></button>'}).join('');
    }else if(!browserTeam){
      step='STEP 4 OF 6';heading='Choose a team';subheading=esc(browserAgeGroup)+' · '+esc(selectedCompetition)+' · '+esc(selectedYear)+'. Teams remain separate.';
      cards=teamNames.map(t=>{const fs=ageScoped.filter(f=>teamLabel(f)===t);return '<button class="media-browser-card media-age-card" data-media-action="open-team" data-team="'+esc(t)+'"><span class="media-browser-card-top"><span class="media-age-mark">'+esc(browserAgeGroup)+'</span><span class="media-browser-total">'+totalFor(fs)+'<small>MEDIA</small></span></span><strong>'+esc(t)+'</strong><small>'+fs.length+' match fixtures</small><span class="media-browser-arrow">Browse seasons <span>→</span></span></button>'}).join('');
    }else if(!selectedSeason){
      step='STEP 5 OF 6';heading='Choose a season';subheading=esc(selectedCompetition)+' · '+esc(selectedYear)+' · '+esc(browserTeam)+'. Seasons are grouped using the fixture competition field.';
      cards=seasons.map(s=>{const fs=scoped.filter(f=>seasonOf(f)===s);return '<button class="media-browser-card media-season-card" data-media-action="open-season" data-season="'+esc(s)+'"><span class="media-browser-card-top"><span class="media-season-mark">'+icon('calendar-days',23)+'</span><span class="media-browser-total">'+totalFor(fs)+'<small>MEDIA</small></span></span><strong>'+esc(s)+'</strong><small>'+fs.length+' match fixtures</small><span class="media-browser-arrow">Browse fixtures <span>→</span></span></button>'}).join('');
    }else{
      step='STEP 6 OF 6';heading=esc(selectedSeason)+' fixtures';subheading=esc(selectedCompetition)+' · '+esc(selectedYear)+' · '+esc(browserTeam)+'. Choose a match to view its photos and videos.';
      cards=visible.map(f=>{const date=f.fixture_date?new Date(f.fixture_date+'T00:00:00').toLocaleDateString('en-SG',{weekday:'short',day:'numeric',month:'short',year:'numeric'}):'Date TBC';const media=countFor(f.id),firstPhoto=firstPhotoFor(f.id);return '<div class="media-fixture-row"><button class="media-fixture-card" data-media-action="open-fixture" data-id="'+esc(f.id)+'">'+(firstPhoto?'<span class="media-fixture-thumb"><img src="'+esc(firstPhoto.imageUrl)+'" alt="'+esc(firstPhoto.title||'Match photo')+'" loading="lazy"></span>':'<span class="media-fixture-thumb media-fixture-thumb-empty"><span>'+icon('image',24)+'</span></span>')+'<span class="media-fixture-date">'+esc(date)+'</span><span class="media-fixture-main"><strong>Gaulois Aerion Academy</strong><span class="media-fixture-opponent">vs '+esc(f.opponent)+'</span><small>'+(f.home_score??'–')+' – '+(f.away_score??'–')+'</small></span><span class="media-fixture-count"><strong>'+media+'</strong><small>MEDIA</small></span><span class="media-fixture-chevron">›</span></button></div>'}).join('');
    }
    const crumbs='<nav class="media-browser-crumb"><button data-media-action="browser-home" class="'+(!selectedYear?'current':'')+'">Years</button>'+(selectedYear?'<span>›</span><button data-media-action="browser-year" data-year="'+esc(selectedYear)+'" class="'+(!selectedCompetition?'current':'')+'">'+esc(selectedYear)+'</button>':'')+(selectedCompetition?'<span>›</span><button data-media-action="browser-competition" data-competition="'+esc(selectedCompetition)+'" class="'+(!browserAgeGroup?'current':'')+'">'+esc(selectedCompetition)+'</button>':'')+(browserAgeGroup?'<span>›</span><button data-media-action="browser-age" data-age="'+esc(browserAgeGroup)+'" class="'+(!browserTeam?'current':'')+'">'+esc(browserAgeGroup)+'</button>':'')+(browserTeam?'<span>›</span><button data-media-action="browser-team" data-team="'+esc(browserTeam)+'" class="'+(!selectedSeason?'current':'')+'">'+esc(browserTeam)+'</button>':'')+(selectedSeason?'<span>›</span><strong>'+esc(selectedSeason)+'</strong>':'')+'</nav>';
    const content=cards?'<div class="'+(selectedSeason?'media-fixture-list':'media-browser-grid')+'">'+cards+'</div>':'<div class="media-browser-empty"><span>'+icon('folder-open',28)+'</span><strong>Nothing here yet</strong><p>No '+(!selectedYear?'years':!selectedCompetition?'competitions':!browserAgeGroup?'age groups':!browserTeam?'teams':!selectedSeason?'seasons':'fixtures')+' are available in this section.</p></div>';
    return header()+'<main class="container media-page media-library-page">'+backButton()+'<div class="media-library-heading"><div><span class="media-library-eyebrow">GAULOIS AERION ACADEMY</span><h2>'+icon('images',25)+' Media Library</h2><p>Browse photos and videos by year, competition, age group, team and season.</p></div><div class="media-library-total"><strong>'+(photos.length+videos.length)+'</strong><span>MEDIA ITEMS</span></div></div>'+crumbs+'<section class="media-browser-section"><div class="media-browser-section-heading"><div><span class="media-browser-step">'+step+'</span><h3>'+heading+'</h3><p>'+subheading+'</p></div></div>'+content+'</section></main>';
  }
  function markup(){
    if(!selectedFixtureId)return hierarchyMarkup();
    const allPhotos=selectedFixtureId?photos.filter(p=>String(p.fixture_id)===String(selectedFixtureId)):photos;
    const allVideos=selectedFixtureId?videos.filter(v=>String(v.fixture_id||'')===String(selectedFixtureId)):videos;
    const ps=activeType==='videos'?[]:allPhotos,vs=activeType==='photos'?[]:allVideos,selected=fixtureFor(selectedFixtureId),total=ps.length+vs.length
    return `${header()}<main class="container media-page">${backButton()}
      <div class="page-heading media-page-heading"><div><h2>${icon('video',25)} Academy Media</h2><p class="muted">Match photos, Veo links and private in-app Drive videos in one place.</p></div><span class="media-count">${total} items</span></div>
      <div class="media-toolbar"><label>Age group<select id="media-age-filter">${ageOptions()}</select></label><label>Matchday<select id="media-browse-match"><option value="">All matchdays</option>${fixtureOptions(selectedAgeGroup==='all'?'':selectedAgeGroup,selectedFixtureId)}</select></label></div>
      <div class="media-type-tabs"><button class="${activeType==='all'?'active':''}" data-media-action="filter-type" data-type="all">All media</button><button class="${activeType==='photos'?'active':''}" data-media-action="filter-type" data-type="photos">Photos</button><button class="${activeType==='videos'?'active':''}" data-media-action="filter-type" data-type="videos">Videos</button></div>
      ${selected?`<button class="secondary-btn media-back-fixtures" data-media-action="browser-back">← Back to fixtures</button><p class="media-selected-match">${esc(fixtureLabel(selected))}</p>`:''}
      ${canEdit()?videoForm():''}
      ${isAdmin()?`<details class="media-admin-panel media-collapsible-panel">
        <summary>Import Google Drive videos</summary>
        <strong>Google Drive videos for in-app playback</strong>
        <p>Choose the age group and fixture, then paste the private Google Drive folder link. New videos are imported as hidden and must be published before parents can view them.</p>
        <label>Step 1 · Age group<select id="media-video-drive-age">${uploadAgeOptions(videoDriveAgeGroup)}</select></label>
        <label>Step 2 · Fixture<select id="media-video-drive-fixture" ${videoDriveAgeGroup?'':'disabled'}><option value="">${videoDriveAgeGroup?'Select fixture':'Select age group first'}</option>${fixtureOptions(videoDriveAgeGroup,videoDriveFixtureId)}</select></label>
        <label>Google Drive folder link<input id="media-video-drive-folder" type="url" placeholder="https://drive.google.com/drive/folders/…"></label>
        <button class="primary-btn" data-media-action="sync-videos">Import videos</button>${selectedFixtureId&&videos.some(v=>String(v.fixture_id)===String(selectedFixtureId)&&v.drive_file_id&&!v.is_published)?`<button class="secondary-btn" data-media-action="publish-all-videos">Publish all videos (${videos.filter(v=>String(v.fixture_id)===String(selectedFixtureId)&&v.drive_file_id&&!v.is_published).length})</button><p>Publishes every hidden Google Drive video for this selected matchday to eligible parents.</p>`:''}
      </details>`:''}
      ${isAdmin()?`<details class="media-admin-panel media-collapsible-panel"><summary>Upload / sync match photos</summary><strong>Connect a private Google Drive match folder</strong><p>Select the age group first, then choose the fixture. New photos stay hidden until published. You can select any Google Drive folder you have access to. The folder does not need to be inside the configured Matches root or an age-group folder.</p><label>Step 1 · Age group<select id="media-photo-age">${uploadAgeOptions(photoAgeGroup)}</select></label><label>Step 2 · Fixture<select id="media-photo-fixture" ${photoAgeGroup?'':'disabled'}><option value="">${photoAgeGroup?'Select fixture':'Select age group first'}</option>${fixtureOptions(photoAgeGroup,photoFixtureId)}</select></label><label>Google Drive folder link<input id="media-drive-folder" type="url" placeholder="https://drive.google.com/drive/folders/…"></label><button class="primary-btn" data-media-action="sync-photos">Sync photos</button>${selectedFixtureId&&photos.some(p=>!p.is_published)?`<button class="secondary-btn" data-media-action="publish-all-photos">Publish all photos (${photos.filter(p=>!p.is_published).length})</button><p>Publishes every hidden photo for this selected matchday to eligible parents.</p>`:''}</details>`:''}
      ${loading?'<div class="empty-state">Loading academy media…</div>':total?`<div class="media-grid">${ps.map(photoCard).join('')}${vs.map(videoCard).join('')}</div>`:'<div class="empty-state"><h3>No media found</h3><p>Published photos and videos for your linked academy teams will appear here.</p></div>'}
    </main>`
  }
  async function render(){loading=true;root.innerHTML=markup();try{await loadAll();loading=false;root.innerHTML=markup()}catch(e){loading=false;root.innerHTML=`${header()}<main class="container">${backButton()}<div class="empty-state">Could not load academy media: ${esc(e.message)}</div></main>`}}
  async function saveVideo(event){
    event.preventDefault();if(!canEdit())throw new Error('Only authorised staff can manage videos.')
    const d=new FormData(event.target),url=String(d.get('video_url')||'').trim();let parsed
    try{parsed=new URL(url)}catch{throw new Error('Enter a valid Veo share link.')}
    if(parsed.protocol!=='https:')throw new Error('The video link must use HTTPS.')
    const age=String(d.get('age_group')||''),fid=String(d.get('fixture_id')||''),fixture=fixtureFor(fid)
    if(!AGE_GROUPS.includes(age)||!fid||!fixture||groupOf(fixture.age_group)!==age)throw new Error('Choose a matchday belonging to the selected age group.')
    if(getProfile()?.role==='coach'&&!allowedGroups().includes(age))throw new Error('You can only manage media for your assigned teams.')
    const payload={title:String(d.get('title')||'').trim(),team_name:fixture.age_group,age_group:age,fixture_id:fid,video_type:String(d.get('video_type')||'match'),recorded_on:String(d.get('recorded_on')||''),video_url:url,description:String(d.get('description')||'').trim()||null}
    if(!payload.title||!payload.recorded_on)throw new Error('Complete the video title and recording date.')
    const result=editingVideo?await supabase.from('videos').update(payload).eq('id',editingVideo.id):await supabase.from('videos').insert({...payload,created_by:getUser()?.id})
    if(result.error)throw result.error
    editingVideo=null;showMessage('Video saved with its age group and matchday assignment.');await render()
  }
  root.addEventListener('change',async e=>{
    if(e.target?.id==='media-age-filter'){selectedAgeGroup=e.target.value;selectedFixtureId='';selectedCompetition='';browserAgeGroup='';browserTeam='';selectedSeason='';await render()}
    else if(e.target?.id==='media-browse-match'){selectedFixtureId=e.target.value;await render()}
    else if(e.target?.id==='media-video-age'){const s=root.querySelector('#media-video-fixture');if(s){s.value='';s.disabled=!e.target.value;s.innerHTML='<option value="">'+(e.target.value?'Select fixture':'Select age group first')+'</option>'+fixtureOptions(e.target.value)}}
    else if(e.target?.id==='media-photo-age'){photoAgeGroup=e.target.value;photoFixtureId='';const s=root.querySelector('#media-photo-fixture');if(s){s.disabled=!photoAgeGroup;s.innerHTML='<option value="">'+(photoAgeGroup?'Select fixture':'Select age group first')+'</option>'+fixtureOptions(photoAgeGroup)}}
    else if(e.target?.id==='media-photo-fixture'){photoFixtureId=e.target.value}
    else if(e.target?.id==='media-video-drive-age'){videoDriveAgeGroup=e.target.value;videoDriveFixtureId='';const s=root.querySelector('#media-video-drive-fixture');if(s){s.disabled=!videoDriveAgeGroup;s.innerHTML='<option value="">'+(videoDriveAgeGroup?'Select fixture':'Select age group first')+'</option>'+fixtureOptions(videoDriveAgeGroup)}}
    else if(e.target?.id==='media-video-drive-fixture'){videoDriveFixtureId=e.target.value}
  })
  root.addEventListener('submit',async e=>{if(e.target?.id==='media-video-form')try{await saveVideo(e)}catch(err){showMessage(err.message||'The video could not be saved.')}})
  root.addEventListener('error',async e=>{
    const img=e.target?.closest?.('img[data-media-photo-id]')
    if(!img)return
    const assetId=img.dataset.mediaPhotoId
    if(img.dataset.mediaPhotoRetried!=='true'){
      img.dataset.mediaPhotoRetried='true'
      const refreshed=await getPhotoImageUrl(assetId)
      if(refreshed){img.src=refreshed;img.closest('a').href=refreshed;return}
    }
    const link=img.closest('a')
    if(link)link.outerHTML='<div class="media-image-placeholder">Photo preview unavailable <button class="secondary-btn" data-media-action="retry-photo" data-id="'+esc(assetId)+'" type="button">Retry preview</button></div>'
  },true)
  root.addEventListener('click',async e=>{
    const b=e.target.closest('[data-media-action]');if(!b)return
    const a=b.dataset.mediaAction
    try{
      if(a==='filter-type'){activeType=b.dataset.type||'all';root.innerHTML=markup()}
      else if(a==='browser-home'){selectedYear='';selectedCompetition='';browserAgeGroup='';browserTeam='';selectedSeason='';selectedAgeGroup='all';selectedFixtureId='';root.innerHTML=markup()}
      else if(a==='open-year'){selectedYear=b.dataset.year||'';selectedCompetition='';browserAgeGroup='';browserTeam='';selectedSeason='';selectedFixtureId='';root.innerHTML=markup()}
      else if(a==='browser-year'){selectedYear=b.dataset.year||'';selectedCompetition='';browserAgeGroup='';browserTeam='';selectedSeason='';selectedFixtureId='';root.innerHTML=markup()}
      else if(a==='browser-age'){browserAgeGroup=b.dataset.age||'';browserTeam='';selectedSeason='';selectedFixtureId='';root.innerHTML=markup()}
      else if(a==='open-team'||a==='browser-team'){browserTeam=b.dataset.team||'';selectedSeason='';selectedFixtureId='';root.innerHTML=markup()}
      else if(a==='open-season'){selectedSeason=b.dataset.season||'';selectedFixtureId='';root.innerHTML=markup()}
      else if(a==='browser-competition'){selectedCompetition=b.dataset.competition||'';browserAgeGroup='';browserTeam='';selectedSeason='';selectedFixtureId='';root.innerHTML=markup()}
      else if(a==='open-competition'){selectedCompetition=b.dataset.competition||'';browserAgeGroup='';browserTeam='';selectedSeason='';selectedFixtureId='';root.innerHTML=markup()}
      else if(a==='open-age'){browserAgeGroup=b.dataset.age||'';browserTeam='';selectedAgeGroup=browserAgeGroup;selectedSeason='';root.innerHTML=markup()}
      else if(a==='open-fixture'){selectedFixtureId=b.dataset.id||'';photoFixtureId=selectedFixtureId;await render()}
      
      else if(a==='browser-back'){selectedFixtureId='';root.innerHTML=markup()}
      else if(a==='cancel-video'){editingVideo=null;root.innerHTML=markup()}
      else if(a==='edit-video'){if(!canEdit())return;editingVideo=videos.find(v=>String(v.id)===String(b.dataset.id))||null;if(editingVideo){selectedAgeGroup=videoAge(editingVideo);selectedFixtureId='';await loadFixtures()}root.innerHTML=markup()}
      else if(a==='delete-video'){if(!canEdit())return;const v=videos.find(x=>String(x.id)===String(b.dataset.id));if(!v||!confirm(`Remove "${v.title}" from Academy Media? The original recording in its source service will remain untouched.`))return;const {error}=await supabase.from('videos').delete().eq('id',v.id);if(error)throw error;showMessage('Video removed from the portal. Original recording untouched.');await render()}
      else if(a==='toggle-video'){if(!isAdmin())return;const v=videos.find(x=>String(x.id)===String(b.dataset.id));if(!v||!v.drive_file_id)return;const {error}=await supabase.from('videos').update({is_published:!v.is_published}).eq('id',v.id);if(error)throw error;showMessage(v.is_published?'Video hidden from parents.':'Video published to eligible parents.');await render()}
      else if(a==='sync-videos'){if(!isAdmin())throw new Error('Only administrators can import Drive videos.');const fid=root.querySelector('#media-video-drive-fixture')?.value,folder=root.querySelector('#media-video-drive-folder')?.value.trim(),chosen=fixtureFor(fid);if(!videoDriveAgeGroup||!fid||!chosen||groupOf(chosen.age_group)!==videoDriveAgeGroup||!folder)throw new Error('Select an age group, its fixture, and paste the Google Drive folder link.');b.disabled=true;b.textContent='Importing…';const {data,error}=await supabase.functions.invoke('u12-drive-media',{body:{action:'sync-videos',fixture_id:fid,drive_folder_url:folder}});if(error){let detail='';try{const response=error.context;if(response&&typeof response.clone==='function'){const payload=await response.clone().json();detail=payload?.error||payload?.message||''}}catch{}throw new Error(detail||error.message||'The video import failed. Check the Google Drive folder and service-account permissions.')}if(data?.error)throw new Error(data.error);selectedFixtureId=fid;selectedAgeGroup=videoDriveAgeGroup;showMessage(`Connected ${data.folder_name}. Scanned ${data.scanned} videos; added ${data.added} hidden; already listed ${data.existing}.`);await render()}
      else if(a==='sync-photos'){if(!isAdmin())throw new Error('Only administrators can connect match folders.');const fid=root.querySelector('#media-photo-fixture')?.value,folder=root.querySelector('#media-drive-folder')?.value.trim(),chosen=fixtureFor(fid);if(!photoAgeGroup||!fid||!chosen||groupOf(chosen.age_group)!==photoAgeGroup||!folder)throw new Error('Select an age group, its fixture, and paste the Google Drive folder link.');b.disabled=true;b.textContent='Syncing…';const {data,error}=await supabase.functions.invoke('u12-drive-media',{body:{action:'sync',fixture_id:fid,drive_folder_url:folder}});if(error){let detail='';try{const response=error.context;if(response&&typeof response.clone==='function'){const payload=await response.clone().json();detail=payload?.error||payload?.message||''}}catch{}throw new Error(detail||error.message||'The photo sync request failed. Check the selected age-group folder and Google Drive permissions.')}if(data?.error)throw new Error(data.error);selectedFixtureId=fid;selectedAgeGroup=groupOf(fixtures.find(f=>String(f.id)===String(fid))?.age_group)||'all';showMessage(`Connected ${data.folder_name}. Scanned ${data.scanned} images; added ${data.added} hidden; already listed ${data.existing}.`);await render()}
      else if(a==='publish-all-photos'){if(!isAdmin())throw new Error('Only administrators can publish photos.');if(!selectedFixtureId)throw new Error('Select a matchday first.');const hidden=photos.filter(p=>String(p.fixture_id)===String(selectedFixtureId)&&!p.is_published);if(!hidden.length)return;if(!confirm(`Publish all ${hidden.length} hidden photos for this matchday to eligible parents?`))return;b.disabled=true;b.textContent='Publishing…';const {error}=await supabase.from('media_assets').update({is_published:true}).eq('fixture_id',selectedFixtureId).eq('is_published',false);if(error)throw error;showMessage(`Published ${hidden.length} photos for this matchday.`);await render()}
      else if(a==='publish-all-videos'){if(!isAdmin())throw new Error('Only administrators can publish videos.');if(!selectedFixtureId)throw new Error('Select a matchday first.');const hidden=videos.filter(v=>String(v.fixture_id)===String(selectedFixtureId)&&v.drive_file_id&&!v.is_published);if(!hidden.length)return;if(!confirm(`Publish all ${hidden.length} hidden Google Drive videos for this matchday to eligible parents?`))return;b.disabled=true;b.textContent='Publishing…';const {error}=await supabase.from('videos').update({is_published:true}).eq('fixture_id',selectedFixtureId).not('drive_file_id','is',null).eq('is_published',false);if(error)throw error;showMessage(`Published ${hidden.length} Google Drive videos for this matchday.`);await render()}
      else if(a==='retry-photo'){const item=photos.find(x=>String(x.id)===String(b.dataset.id));if(!item)return;b.disabled=true;b.textContent='Retrying…';item.imageUrl=await getPhotoImageUrl(item.id);if(!item.imageUrl)throw new Error('The photo could not be retrieved. Check your access and try again.');root.innerHTML=markup()}
      else if(a==='toggle-photo'){if(!isAdmin())return;const item=photos.find(x=>x.id===b.dataset.id);if(!item)return;const {error}=await supabase.from('media_assets').update({is_published:!item.is_published}).eq('id',item.id);if(error)throw error;await render()}
      else if(a==='remove-photo'){if(!isAdmin())return;const item=photos.find(x=>x.id===b.dataset.id);if(!item||!confirm(`Remove "${item.title}" from the portal? The Drive original remains untouched.`))return;const {error}=await supabase.from('media_assets').delete().eq('id',item.id);if(error)throw error;await render()}
    }catch(err){showMessage(err.message||'Media action failed.');if(a==='sync-photos')await render()}
  })
  return {render,setFixture(id){selectedFixtureId=String(id||'');photoFixtureId=selectedFixtureId}}
}
