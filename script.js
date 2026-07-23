// RAJGURU - Anti Gravity Runner v4.0 (Clean)
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// DOM Cache
const dom = {
    hud: document.getElementById('hud'),
    hudScore: document.getElementById('hud-score'),
    hudTime: document.getElementById('hud-time'),
    hudLevel: document.getElementById('hud-level'),
    hudMessage: document.getElementById('hud-message'),
    tutorialHint: document.getElementById('tutorial-hint'),
    goScore: document.getElementById('go-score'),
    goHighscore: document.getElementById('go-highscore'),
    goTime: document.getElementById('go-time'),
    goLevel: document.getElementById('go-level'),
    diffText: document.getElementById('diff-text'),
    menuHighscore: document.getElementById('menu-highscore'),
};

// All Screens
const allScreens = document.querySelectorAll('.screen');

// Game State
let gameState = 'menu';
let lastFrameTime = 0;
let score = 0, crystalsCollected = 0;
let currentSpeed = 5;
let screenShake = 0, gridOffset = 0;
let floorY, ceilY;
let currentLevelPhase = 0;
let currentLevel = 0;
let player, obstacles = [], crystals = [], particles = [];
let spawnTimer = 0, gameStartTime = 0;

// Save Data
const STORAGE_KEY = 'RAJGURU_V4';
let saveData = {
    highscores: { easy: 0, medium: 0, hard: 0, impossible: 0 },
    settings: { sfx: true, difficulty: 'hard' },
    stats: { totalFlips: 0, totalCrystals: 0 },
    achievements: {}
};

const difficulties = {
    easy:       { mult: 0.55 },
    medium:     { mult: 0.75 },
    hard:       { mult: 1.0  },
    impossible: { mult: 1.35 }
};

// 10 Level Progression System
const LEVELS = [
    { minTime: 0,   obstaclePhase: 0, baseSpeed: 3.5, spawnMs: 2200 }, // Level 1
    { minTime: 20,  obstaclePhase: 0, baseSpeed: 5,   spawnMs: 1900 }, // Level 2
    { minTime: 40,  obstaclePhase: 1, baseSpeed: 6.5, spawnMs: 1600 }, // Level 3
    { minTime: 60,  obstaclePhase: 1, baseSpeed: 8,   spawnMs: 1350 }, // Level 4
    { minTime: 80,  obstaclePhase: 2, baseSpeed: 10,  spawnMs: 1100 }, // Level 5
    { minTime: 100, obstaclePhase: 2, baseSpeed: 12,  spawnMs: 920  }, // Level 6
    { minTime: 120, obstaclePhase: 3, baseSpeed: 14,  spawnMs: 760  }, // Level 7
    { minTime: 140, obstaclePhase: 3, baseSpeed: 16,  spawnMs: 620  }, // Level 8
    { minTime: 160, obstaclePhase: 3, baseSpeed: 18.5,spawnMs: 490  }, // Level 9
    { minTime: 180, obstaclePhase: 3, baseSpeed: 22,  spawnMs: 360  }, // Level 10 - INSANE
];

// ── Audio ─────────────────────────────────────────────────────────────────────
const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
let audioCtx;
try { audioCtx = new AudioCtxClass(); } catch(e) {}

function playSound(type) {
    if (!audioCtx || !saveData.settings.sfx) return;
    try {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain); gain.connect(audioCtx.destination);
        if (type === 'flip') {
            osc.type = 'sine'; osc.frequency.setValueAtTime(400, audioCtx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(800, audioCtx.currentTime + 0.1);
            gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.1);
        } else if (type === 'crystal') {
            osc.type = 'square'; osc.frequency.setValueAtTime(880, audioCtx.currentTime);
            gain.gain.setValueAtTime(0.05, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.15);
        } else if (type === 'crash') {
            osc.type = 'sawtooth'; osc.frequency.setValueAtTime(100, audioCtx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(10, audioCtx.currentTime + 0.3);
            gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
        }
        osc.start(); osc.stop(audioCtx.currentTime + 0.35);
    } catch(e) {}
}

function resumeAudio() {
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}

// ── Resize ────────────────────────────────────────────────────────────────────
function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    
    let margin = Math.min(100, canvas.height * 0.15);
    if (canvas.height < 500) margin = Math.max(40, canvas.height * 0.12);
    
    floorY = canvas.height - margin;
    ceilY = margin;
    
    if (typeof player !== 'undefined' && player) {
        if (player.y > floorY - player.size) { player.y = floorY - player.size; player.vy = 0; player.isGrounded = true; }
        if (player.y < ceilY) { player.y = ceilY; player.vy = 0; player.isGrounded = true; }
    }
}
let resizeTimeout;
window.addEventListener('resize', () => {
    clearTimeout(resizeTimeout);
    resizeTimeout = setTimeout(resize, 150);
});
window.addEventListener('orientationchange', () => {
    clearTimeout(resizeTimeout);
    resizeTimeout = setTimeout(resize, 250);
});
resize();

// ── Save / Load ───────────────────────────────────────────────────────────────
function saveToDisk() { localStorage.setItem(STORAGE_KEY, JSON.stringify(saveData)); }

function loadFromDisk() {
    try {
        let d = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
        if (d.highscores) Object.assign(saveData.highscores, d.highscores);
        if (d.settings)   Object.assign(saveData.settings,   d.settings);
        if (d.stats)      Object.assign(saveData.stats,      d.stats);
        if (d.achievements) Object.assign(saveData.achievements, d.achievements);
    } catch(e) {}
    updateUI();
    updateAchUI();
}

function updateUI() {
    if (dom.diffText)     dom.diffText.innerText = saveData.settings.difficulty.toUpperCase();
    if (dom.menuHighscore) dom.menuHighscore.innerText = saveData.highscores[saveData.settings.difficulty] || 0;
    let ids = ['hs-1','hs-2','hs-3','hs-4'];
    let keys = ['easy','medium','hard','impossible'];
    ids.forEach((id,i) => { let el = document.getElementById(id); if(el) el.innerText = saveData.highscores[keys[i]] || 0; });
    let sfxEl = document.getElementById('set-sfx');
    if (sfxEl) sfxEl.checked = saveData.settings.sfx;
}

function updateAchUI() {
    let keys = Object.keys(saveData.achievements);
    keys.forEach(k => {
        let el = document.getElementById('ach-' + k);
        if (el) el.classList.add('unlocked');
    });
}

// ── Particle ──────────────────────────────────────────────────────────────────
class Particle {
    constructor(x, y, color) {
        this.x = x; this.y = y; this.color = color;
        this.vx = (Math.random()-0.5)*14; this.vy = (Math.random()-0.5)*14;
        this.life = 1; this.size = Math.random()*6+2;
    }
    update() { this.x+=this.vx; this.y+=this.vy; this.life-=0.02; }
    draw() {
        ctx.globalAlpha = Math.max(0, this.life);
        ctx.fillStyle = this.color;
        ctx.fillRect(this.x, this.y, this.size, this.size);
        ctx.globalAlpha = 1;
    }
}
function burst(x, y, color, n) { for(let i=0;i<n;i++) particles.push(new Particle(x,y,color)); }

// ── Player ────────────────────────────────────────────────────────────────────
class Player {
    constructor() {
        this.size = 35;
        this.x = canvas.width * 0.2;
        this.y = floorY - this.size;
        this.color = '#00ffff';
        this.gravity = 1;
        this.vy = 0;
        this.isGrounded = true;
        this.trail = [];
    }
    flip() {
        if (!this.isGrounded) return;
        this.gravity *= -1;
        this.vy = this.gravity * 12;
        this.isGrounded = false;
        playSound('flip');
        dom.hudMessage.classList.add('hidden');
        saveData.stats.totalFlips++;
    }
    update() {
        this.y += this.vy;
        if (this.gravity === 1) {
            if (this.y >= floorY - this.size) { this.y = floorY-this.size; this.vy=0; this.isGrounded=true; }
            else this.vy += 0.8;
        } else {
            if (this.y <= ceilY) { this.y=ceilY; this.vy=0; this.isGrounded=true; }
            else this.vy -= 0.8;
        }
        this.trail.push({x:this.x, y:this.y, life:1});
        if (this.trail.length > 20) this.trail.shift();
        for (let t of this.trail) { t.life-=0.05; t.x-=currentSpeed*0.5; }
        this.trail = this.trail.filter(t => t.life > 0);
    }
    draw() {
        ctx.save();
        ctx.lineWidth = 2;
        this.trail.forEach(t => {
            ctx.globalAlpha = t.life * 0.4;
            ctx.strokeStyle = '#ff00ff';
            ctx.strokeRect(t.x, t.y, this.size, this.size);
        });
        ctx.globalAlpha = 1;
        ctx.shadowColor = this.color; ctx.shadowBlur = 18;
        ctx.strokeStyle = this.color; ctx.lineWidth = 3;
        ctx.strokeRect(this.x, this.y, this.size, this.size);
        ctx.fillStyle = this.color; ctx.shadowBlur = 0;
        ctx.fillRect(this.x+8, this.y+8, this.size-16, this.size-16);
        ctx.restore();
    }
}

// ── Obstacle ──────────────────────────────────────────────────────────────────
class Obstacle {
    constructor(phase) {
        this.x = canvas.width + 10;
        this.passed = false;
        let types = [0];
        if (phase >= 1) types.push(1);
        if (phase >= 2) types.push(2);
        if (phase >= 3) types.push(3);
        this.type = types[Math.floor(Math.random()*types.length)];
        this.angle = 0;
        if (this.type === 0) {
            this.width=40+Math.random()*40; this.height=40+Math.random()*20;
            this.y=floorY; this.color='#ff0055';
        } else if (this.type === 1) {
            this.width=40+Math.random()*40; this.height=40+Math.random()*20;
            this.y=ceilY; this.color='#ff0055';
        } else if (this.type === 2) {
            this.width=40; this.height=40;
            this.y=ceilY+50+Math.random()*(floorY-ceilY-100); this.color='#00ffff';
        } else {
            this.width=50; this.height=50;
            this.y=ceilY+50+Math.random()*(floorY-ceilY-100); this.color='#ffaa00';
        }
    }
    update() { this.x-=currentSpeed; if(this.type===3) this.angle+=0.1; }
    draw() {
        ctx.save();
        ctx.shadowBlur=15; ctx.shadowColor=this.color;
        if (this.type===0) {
            ctx.strokeStyle=this.color; ctx.lineWidth=2; ctx.fillStyle='rgba(255,0,85,0.2)';
            ctx.beginPath(); ctx.moveTo(this.x,this.y); ctx.lineTo(this.x+this.width/2,this.y-this.height); ctx.lineTo(this.x+this.width,this.y); ctx.closePath(); ctx.stroke(); ctx.fill();
        } else if (this.type===1) {
            ctx.strokeStyle=this.color; ctx.lineWidth=2; ctx.fillStyle='rgba(255,0,85,0.2)';
            ctx.beginPath(); ctx.moveTo(this.x,this.y); ctx.lineTo(this.x+this.width/2,this.y+this.height); ctx.lineTo(this.x+this.width,this.y); ctx.closePath(); ctx.stroke(); ctx.fill();
        } else if (this.type===2) {
            ctx.strokeStyle=this.color; ctx.lineWidth=3;
            ctx.strokeRect(this.x,this.y,this.width,this.height);
        } else {
            ctx.translate(this.x+this.width/2, this.y+this.height/2);
            ctx.rotate(this.angle);
            ctx.strokeStyle=this.color; ctx.lineWidth=2;
            ctx.beginPath();
            for(let i=0;i<8;i++){ctx.lineTo(this.width/2,0);ctx.lineTo(this.width/2+10,5);ctx.rotate(Math.PI/4);}
            ctx.closePath(); ctx.stroke();
        }
        ctx.restore();
    }
}

// ── Crystal ───────────────────────────────────────────────────────────────────
class Crystal {
    constructor() {
        this.size=20; this.x=canvas.width; this.baseY=ceilY+60+Math.random()*(floorY-ceilY-120);
        this.y=this.baseY; this.angle=0; this.collected=false; this.color='#ffcc00';
    }
    update() { this.x-=currentSpeed; this.angle+=0.05; this.y=this.baseY+Math.sin(this.angle)*15; }
    draw() {
        if(this.collected) return;
        ctx.save(); ctx.translate(this.x,this.y); ctx.rotate(this.angle);
        ctx.shadowBlur=12; ctx.shadowColor=this.color; ctx.fillStyle=this.color;
        ctx.beginPath(); ctx.moveTo(0,-this.size/2); ctx.lineTo(this.size/2,0); ctx.lineTo(0,this.size/2); ctx.lineTo(-this.size/2,0); ctx.closePath(); ctx.fill();
        ctx.restore();
    }
}

// ── Collision ─────────────────────────────────────────────────────────────────
function aabb(r1,r2){return r1.x<r2.x+r2.w&&r1.x+r1.w>r2.x&&r1.y<r2.y+r2.h&&r1.y+r1.h>r2.y;}

function handleCollisions() {
    const pr = {x:player.x+5,y:player.y+5,w:player.size-10,h:player.size-10};
    for (let o of obstacles) {
        let or;
        if      (o.type===0) or={x:o.x+5,y:o.y-o.height,w:o.width-10,h:o.height};
        else if (o.type===1) or={x:o.x+5,y:o.y,w:o.width-10,h:o.height};
        else                 or={x:o.x,y:o.y,w:o.width,h:o.height};
        if (aabb(pr,or)) { gameOver(); return; }
        if (!o.passed && player.x > o.x+o.width) { o.passed=true; score+=10; }
    }
    for (let c of crystals) {
        if (!c.collected && Math.hypot(player.x+player.size/2-c.x, player.y+player.size/2-c.y) < player.size/2+c.size) {
            c.collected=true; burst(c.x,c.y,c.color,12); playSound('crystal');
            score+=50; crystalsCollected++; saveData.stats.totalCrystals++;
        }
    }
}

// ── Background ────────────────────────────────────────────────────────────────
function drawBG() {
    ctx.fillStyle='rgba(2,1,17,0.5)'; ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.strokeStyle='rgba(0,255,255,0.1)'; ctx.lineWidth=1;
    gridOffset=(gridOffset+currentSpeed*0.2)%50;
    ctx.beginPath();
    for(let x=-gridOffset;x<canvas.width;x+=50){ctx.moveTo(x,0);ctx.lineTo(x,canvas.height);}
    for(let y=0;y<canvas.height;y+=50){ctx.moveTo(0,y);ctx.lineTo(canvas.width,y);}
    ctx.stroke();
    ctx.strokeStyle='#00ffff'; ctx.lineWidth=2; ctx.shadowBlur=10; ctx.shadowColor='#00ffff';
    ctx.beginPath(); ctx.moveTo(0,ceilY); ctx.lineTo(canvas.width,ceilY); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0,floorY); ctx.lineTo(canvas.width,floorY); ctx.stroke();
    ctx.shadowBlur=0;
}

// ── Game Init / Over ──────────────────────────────────────────────────────────
function initGame() {
    player=new Player(); obstacles=[]; crystals=[]; particles=[];
    score=0; crystalsCollected=0; currentLevelPhase=0; currentLevel=0;
    gameStartTime=performance.now();
    dom.hudMessage.classList.add('hidden');
    dom.tutorialHint.classList.remove('hidden');
    let dKey=saveData.settings.difficulty;
    if(dKey==='impossible'){ currentLevel=4; currentLevelPhase=2; dom.tutorialHint.classList.add('hidden'); }
}

function showLevelUp(levelNum) {
    let colors = ['#00ffff','#33ff33','#ffaa00','#ff66ff','#ff3366','#ffcc00','#00ffff','#ff00ff','#ffaa00','#ff0000'];
    let col = colors[levelNum-1] || '#fff';
    dom.hudMessage.innerHTML='<span style="color:'+col+';text-shadow:0 0 15px '+col+';">LEVEL '+levelNum+'</span><br><span style="font-size:0.5em;color:#ffaa00;">'+(levelNum===10?'🔥 MAX LEVEL! 🔥':'SPEED UP! +'+(levelNum*2)+'pts</span>');
    dom.hudMessage.classList.remove('hidden');
    playSound('crystal');
    setTimeout(()=>dom.hudMessage.classList.add('hidden'), levelNum===10?3500:2000);
}

function gameOver() {
    gameState='gameover'; playSound('crash');
    for(let i=0;i<80;i++){
        let p=new Particle(player.x+player.size/2,player.y+player.size/2,player.color);
        p.vx=(Math.random()-0.5)*18; p.vy=(Math.random()-0.5)*18; p.size=Math.random()*8+2;
        particles.push(p);
    }
    screenShake=15;
    let dKey=saveData.settings.difficulty;
    let hi=saveData.highscores[dKey]||0;
    if(score>hi) saveData.highscores[dKey]=Math.floor(score);
    saveToDisk(); updateUI();
    if(dom.goScore) dom.goScore.innerText=Math.floor(score);
    if(dom.goHighscore) dom.goHighscore.innerText=saveData.highscores[dKey];
    if(dom.goTime) dom.goTime.innerText=dom.hudTime.innerText;
    if(dom.goLevel) dom.goLevel.innerText=currentLevel+1;
    setTimeout(()=>{ dom.hud.classList.add('hidden'); showScreen('gameover'); }, 1000);
}

// ── Screen Nav ────────────────────────────────────────────────────────────────
function showScreen(id) {
    allScreens.forEach(s=>s.classList.remove('active'));
    if(id==='playing') return; // just canvas + hud
    let el=document.getElementById(id==='mainMenu'?'screen-main-menu':'screen-'+id);
    if(el) el.classList.add('active');
}

function toggleFullScreen() {
    let doc = window.document;
    let docEl = doc.documentElement;
    let requestFullScreen = docEl.requestFullscreen || docEl.mozRequestFullScreen || docEl.webkitRequestFullScreen || docEl.msRequestFullscreen;
    
    if (!doc.fullscreenElement && !doc.mozFullScreenElement && !doc.webkitFullscreenElement && !doc.msFullscreenElement) {
        if (requestFullScreen) {
            requestFullScreen.call(docEl).catch(err => console.log("Fullscreen error:", err));
        }
    }
}

// Enter fullscreen on very first tap anywhere
const initFullScreen = () => {
    toggleFullScreen();
    document.removeEventListener('touchstart', initFullScreen);
    document.removeEventListener('mousedown', initFullScreen);
};
document.addEventListener('touchstart', initFullScreen, {passive: false});
document.addEventListener('mousedown', initFullScreen);

function startGame() {
    resumeAudio();
    toggleFullScreen();
    initGame();
    gameState='playing';
    showScreen('playing');
    dom.hud.classList.remove('hidden');
    spawnTimer=performance.now();
}

// Mobile tap button
let mobileTapBtn = document.getElementById('mobile-tap-btn');
if(mobileTapBtn){
    mobileTapBtn.addEventListener('touchstart', e=>{
        e.preventDefault(); e.stopPropagation();
        resumeAudio();
        if(gameState==='playing') player.flip();
        else if(gameState==='gameover') startGame();
    }, {passive:false});
    mobileTapBtn.addEventListener('click', e=>{
        e.stopPropagation();
        resumeAudio();
        if(gameState==='playing') player.flip();
        else if(gameState==='gameover') startGame();
    });
}

// ── Game Loop ─────────────────────────────────────────────────────────────────
function loop(ts) {
    requestAnimationFrame(loop);
    if(!lastFrameTime) lastFrameTime=ts;
    let dt=ts-lastFrameTime; lastFrameTime=ts;

    drawBG();

    if(screenShake>0){
        ctx.save(); ctx.translate((Math.random()-0.5)*screenShake,(Math.random()-0.5)*screenShake);
        screenShake*=0.85; if(screenShake<0.5) screenShake=0;
    }

    if(gameState==='playing'){
        player.update();
        player.draw();

        let dKey=saveData.settings.difficulty;
        let diffMult=(difficulties[dKey]||difficulties.hard).mult;
        let elapsed=Math.floor((performance.now()-gameStartTime)/1000);

        // 10-Level Progression
        let newLevel=0;
        for(let i=LEVELS.length-1;i>=0;i--){
            if(elapsed>=LEVELS[i].minTime){newLevel=i;break;}
        }
        if(dKey==='impossible') newLevel=Math.max(newLevel,4);

        if(newLevel>currentLevel){
            currentLevel=newLevel;
            currentLevelPhase=LEVELS[currentLevel].obstaclePhase;
            dom.tutorialHint.classList.add('hidden');
            showLevelUp(currentLevel+1);
        }

        // Speed & Spawn from level data
        currentSpeed = LEVELS[currentLevel].baseSpeed * diffMult;
        let spawnRate = LEVELS[currentLevel].spawnMs / diffMult;

        if(ts-spawnTimer>spawnRate){
            obstacles.push(new Obstacle(currentLevelPhase));
            if(Math.random()>0.4) crystals.push(new Crystal());
            spawnTimer=ts;
        }

        for(let i=obstacles.length-1;i>=0;i--){
            obstacles[i].update(dt); obstacles[i].draw();
            if(obstacles[i].x+obstacles[i].width<0) obstacles.splice(i,1);
        }
        for(let i=crystals.length-1;i>=0;i--){
            crystals[i].update(); crystals[i].draw();
            if(crystals[i].x+crystals[i].size<0) crystals.splice(i,1);
        }

        handleCollisions();

        score+=currentSpeed/10;
        dom.hudScore.innerText=Math.floor(score);
        dom.hudTime.innerText=String(Math.floor(elapsed/60)).padStart(2,'0')+':'+String(elapsed%60).padStart(2,'0');
        dom.hudLevel.innerText=currentLevel+1;

    }

    // Particles always update
    for(let i=particles.length-1;i>=0;i--){
        particles[i].update(); particles[i].draw();
        if(particles[i].life<=0) particles.splice(i,1);
    }

    if(screenShake>0) ctx.restore();
}

// ── Input ─────────────────────────────────────────────────────────────────────
function handleInput(e) {
    resumeAudio();
    let isKey = e.type==='keydown';
    let isAction = isKey && (e.code==='Space'||e.code==='ArrowUp');
    let isTap = (e.type==='touchstart'||e.type==='mousedown') && e.target.tagName!=='BUTTON' && !e.target.closest('button') && !e.target.closest('.hud-top');
    if(isTap && e.type==='touchstart' && e.cancelable) e.preventDefault();

    if(gameState==='playing'){
        if(isAction||isTap) player.flip();
        if(isKey&&(e.code==='KeyP'||e.code==='Escape')){ gameState='paused'; showScreen('pause'); }
    } else if(gameState==='paused'){
        if(isKey&&(e.code==='KeyP'||e.code==='Escape')){ gameState='playing'; showScreen('playing'); }
    } else if(gameState==='gameover'){
        if(isAction||isTap) startGame();
    }
}
window.addEventListener('keydown', handleInput);
window.addEventListener('touchstart', handleInput, {passive:false});
window.addEventListener('mousedown', handleInput);

// ── Buttons ───────────────────────────────────────────────────────────────────
document.getElementById('btn-play').addEventListener('click', startGame);
document.getElementById('btn-restart').addEventListener('click', startGame);
document.getElementById('btn-resume').addEventListener('click', ()=>{ gameState='playing'; showScreen('playing'); lastFrameTime=performance.now(); });
document.getElementById('btn-pause').addEventListener('click', ()=>{ gameState='paused'; showScreen('pause'); });
document.getElementById('hud-grav-icon').addEventListener('click', ()=>{ if(gameState==='playing') player.flip(); });

let dismissBtn = document.getElementById('btn-dismiss-warning');
if (dismissBtn) {
    dismissBtn.addEventListener('click', () => {
        let warning = document.getElementById('rotate-warning');
        if (warning) warning.classList.add('dismissed');
        resize(); // force resize just in case
    });
}

document.getElementById('btn-instructions').addEventListener('click', ()=>showScreen('instructions'));
document.getElementById('btn-settings').addEventListener('click', ()=>showScreen('settings'));
document.getElementById('btn-highscores').addEventListener('click', ()=>showScreen('highscores'));
document.getElementById('btn-achievements').addEventListener('click', ()=>showScreen('achievements'));

document.querySelectorAll('.btn-mainmenu').forEach(b=>b.addEventListener('click', ()=>{
    gameState='menu'; dom.hud.classList.add('hidden'); showScreen('mainMenu'); updateUI();
}));

let sfxEl=document.getElementById('set-sfx');
if(sfxEl) sfxEl.addEventListener('change', e=>{ saveData.settings.sfx=e.target.checked; saveToDisk(); });

let resetEl=document.getElementById('btn-reset-score');
if(resetEl) resetEl.addEventListener('click', ()=>{
    if(confirm('Reset all scores?')){ saveData.highscores={easy:0,medium:0,hard:0,impossible:0}; saveToDisk(); updateUI(); }
});

const diffOrder=['easy','medium','hard','impossible'];
let dnEl=document.getElementById('diff-next');
let dpEl=document.getElementById('diff-prev');
if(dnEl) dnEl.addEventListener('click', ()=>{
    let i=diffOrder.indexOf(saveData.settings.difficulty);
    saveData.settings.difficulty=diffOrder[(i+1)%diffOrder.length];
    saveToDisk(); updateUI();
});
if(dpEl) dpEl.addEventListener('click', ()=>{
    let i=diffOrder.indexOf(saveData.settings.difficulty);
    saveData.settings.difficulty=diffOrder[(i-1+diffOrder.length)%diffOrder.length];
    saveToDisk(); updateUI();
});

// ── Start ─────────────────────────────────────────────────────────────────────
loadFromDisk();
requestAnimationFrame(loop);
