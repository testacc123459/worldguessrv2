/* global LOCATIONS from locations.js */
'use strict';

// ─── Constants ───────────────────────────────────────────────────────────────
const TOTAL_ROUNDS = 5;
const MAX_SCORE_PER_ROUND = 5000;
/** Distance (km) at which score reaches 0 */
const SCORE_DECAY_KM = 20000;

// ─── State ────────────────────────────────────────────────────────────────────
let map;
let guessMarker = null;
let actualMarker = null;
let resultLine = null;

let currentRound = 0;
let totalScore = 0;
let roundResults = [];

let usedIndices = new Set();
let currentLocation = null;
let guessLatLng = null;
let roundActive = false;

// ─── DOM refs ─────────────────────────────────────────────────────────────────
const splashScreen    = document.getElementById('splash-screen');
const gameScreen      = document.getElementById('game-screen');
const summaryScreen   = document.getElementById('summary-screen');

const startBtn        = document.getElementById('start-btn');
const submitBtn       = document.getElementById('submit-btn');
const nextBtn         = document.getElementById('next-btn');
const playAgainBtn    = document.getElementById('play-again-btn');

const hudRound        = document.getElementById('hud-round');
const hudScore        = document.getElementById('hud-score');
const roundDots       = document.querySelectorAll('.round-dot');

const locationPhoto   = document.getElementById('location-photo');
const photoLoading    = document.getElementById('photo-loading');
const mapHint         = document.getElementById('map-hint');
const guessStatus     = document.getElementById('guess-status');

const resultOverlay   = document.getElementById('result-overlay');
const resultName      = document.getElementById('result-name');
const resultDist      = document.getElementById('result-dist');
const resultScore     = document.getElementById('result-score');

const summaryTotal    = document.getElementById('summary-total');
const summaryBar      = document.getElementById('summary-bar');
const summaryRounds   = document.getElementById('summary-rounds');

// ─── Map initialisation ───────────────────────────────────────────────────────
function initMap() {
  map = L.map('map', {
    center: [20, 0],
    zoom: 2,
    minZoom: 1,
    maxZoom: 18,
    zoomControl: true,
    attributionControl: true,
  });

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  }).addTo(map);

  map.on('click', onMapClick);
}

// ─── Haversine ────────────────────────────────────────────────────────────────
function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function toRad(deg) { return deg * Math.PI / 180; }

// ─── Scoring ──────────────────────────────────────────────────────────────────
function calcScore(distKm) {
  if (distKm <= 0) return MAX_SCORE_PER_ROUND;
  const score = Math.round(MAX_SCORE_PER_ROUND * Math.exp(-distKm / (SCORE_DECAY_KM / 10)));
  return Math.max(0, Math.min(MAX_SCORE_PER_ROUND, score));
}

// ─── Pick random location ─────────────────────────────────────────────────────
function pickLocation() {
  if (usedIndices.size >= LOCATIONS.length) usedIndices.clear();
  let idx;
  do { idx = Math.floor(Math.random() * LOCATIONS.length); } while (usedIndices.has(idx));
  usedIndices.add(idx);
  return LOCATIONS[idx];
}

// ─── Round lifecycle ──────────────────────────────────────────────────────────
function startRound() {
  currentRound++;
  guessLatLng = null;
  roundActive = true;

  // Update HUD
  hudRound.textContent = `${currentRound} / ${TOTAL_ROUNDS}`;
  hudScore.textContent = totalScore.toLocaleString();
  updateDots();

  // Clear map state
  if (guessMarker)  { map.removeLayer(guessMarker);  guessMarker = null; }
  if (actualMarker) { map.removeLayer(actualMarker); actualMarker = null; }
  if (resultLine)   { map.removeLayer(resultLine);   resultLine = null; }
  map.setView([20, 0], 2);

  // Reset UI
  resultOverlay.classList.remove('visible');
  submitBtn.disabled = true;
  guessStatus.textContent = 'Click the map to place your guess';
  mapHint.classList.remove('hidden');

  // Load photo
  currentLocation = pickLocation();
  photoLoading.style.display = 'flex';
  locationPhoto.style.opacity = '0';
  locationPhoto.src = '';

  const img = new Image();
  img.onload = () => {
    locationPhoto.src = currentLocation.image;
    locationPhoto.style.opacity = '1';
    photoLoading.style.display = 'none';
  };
  img.onerror = () => {
    // Fallback: show a placeholder text
    photoLoading.querySelector('p').textContent = '⚠ Image unavailable — still guess!';
    photoLoading.style.display = 'flex';
  };
  img.src = currentLocation.image;
}

function updateDots() {
  roundDots.forEach((dot, i) => {
    dot.classList.remove('active', 'done');
    if (i < currentRound - 1) dot.classList.add('done');
    else if (i === currentRound - 1) dot.classList.add('active');
  });
}

// ─── Map interaction ──────────────────────────────────────────────────────────
function onMapClick(e) {
  if (!roundActive) return;

  guessLatLng = e.latlng;
  mapHint.classList.add('hidden');
  guessStatus.textContent = `Pinned: ${guessLatLng.lat.toFixed(2)}°, ${guessLatLng.lng.toFixed(2)}°`;
  submitBtn.disabled = false;

  if (guessMarker) map.removeLayer(guessMarker);
  guessMarker = L.marker(guessLatLng, { icon: guessIcon() }).addTo(map);
}

function guessIcon() {
  return L.divIcon({
    className: '',
    html: `<div style="
      width:28px;height:28px;border-radius:50% 50% 50% 0;
      background:#3b82f6;border:3px solid #fff;
      transform:rotate(-45deg);
      box-shadow:0 2px 8px rgba(0,0,0,0.5);
    "></div>`,
    iconAnchor: [14, 28],
    iconSize: [28, 28],
  });
}

function actualIcon() {
  return L.divIcon({
    className: '',
    html: `<div style="
      width:28px;height:28px;border-radius:50% 50% 50% 0;
      background:#ef4444;border:3px solid #fff;
      transform:rotate(-45deg);
      box-shadow:0 2px 8px rgba(0,0,0,0.5);
    "></div>`,
    iconAnchor: [14, 28],
    iconSize: [28, 28],
  });
}

// ─── Submit guess ─────────────────────────────────────────────────────────────
function submitGuess() {
  if (!guessLatLng || !roundActive) return;
  roundActive = false;
  submitBtn.disabled = true;

  const { lat, lng, name } = currentLocation;
  const distKm = haversineKm(guessLatLng.lat, guessLatLng.lng, lat, lng);
  const score = calcScore(distKm);
  totalScore += score;

  roundResults.push({ name, distKm, score });

  // Draw result on map
  actualMarker = L.marker([lat, lng], { icon: actualIcon() })
    .bindPopup(`<strong>${name}</strong>`)
    .addTo(map);

  resultLine = L.polyline(
    [[guessLatLng.lat, guessLatLng.lng], [lat, lng]],
    { color: '#fbbf24', weight: 2, dashArray: '6 4', opacity: 0.85 }
  ).addTo(map);

  // Fit map to show both markers
  const bounds = L.latLngBounds([guessLatLng, [lat, lng]]);
  map.fitBounds(bounds.pad(0.3));

  // Show result overlay
  resultName.textContent = name;
  resultDist.textContent = distKm < 10
    ? `${Math.round(distKm * 10) / 10} km`
    : `${Math.round(distKm).toLocaleString()} km`;
  resultScore.textContent = `+${score.toLocaleString()}`;
  resultOverlay.classList.add('visible');

  hudScore.textContent = totalScore.toLocaleString();
  updateDots();
}

// ─── Next round / End game ────────────────────────────────────────────────────
function nextRound() {
  if (currentRound >= TOTAL_ROUNDS) {
    showSummary();
  } else {
    startRound();
  }
}

function showSummary() {
  gameScreen.classList.remove('active');
  summaryScreen.classList.add('active');

  summaryTotal.textContent = totalScore.toLocaleString();
  const pct = (totalScore / (MAX_SCORE_PER_ROUND * TOTAL_ROUNDS)) * 100;
  summaryBar.style.width = `${pct}%`;

  summaryRounds.innerHTML = roundResults.map((r, i) => `
    <div class="round-row">
      <span class="rr-num">Round ${i + 1}</span>
      <span class="rr-name">${r.name}</span>
      <span class="rr-dist">${r.distKm < 10 ? (Math.round(r.distKm * 10) / 10) + ' km' : Math.round(r.distKm).toLocaleString() + ' km'}</span>
      <span class="rr-score">+${r.score.toLocaleString()}</span>
    </div>
  `).join('');
}

function resetGame() {
  currentRound = 0;
  totalScore = 0;
  roundResults = [];
  usedIndices.clear();
  guessLatLng = null;
  roundActive = false;

  if (guessMarker)  { map.removeLayer(guessMarker);  guessMarker = null; }
  if (actualMarker) { map.removeLayer(actualMarker); actualMarker = null; }
  if (resultLine)   { map.removeLayer(resultLine);   resultLine = null; }

  summaryScreen.classList.remove('active');
  gameScreen.classList.add('active');

  // Force map resize after screen switch
  setTimeout(() => { map.invalidateSize(); startRound(); }, 50);
}

// ─── Event listeners ──────────────────────────────────────────────────────────
startBtn.addEventListener('click', () => {
  splashScreen.classList.remove('active');
  gameScreen.classList.add('active');
  initMap();
  setTimeout(() => { map.invalidateSize(); startRound(); }, 50);
});

submitBtn.addEventListener('click', submitGuess);

nextBtn.addEventListener('click', nextRound);

playAgainBtn.addEventListener('click', resetGame);
