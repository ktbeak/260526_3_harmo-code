// Harmo-Code Main Application Initializer and Controller (app.js)
import audioEngine from './audio.js';
import recorder from './recorder.js';
import analyzer from './analyzer.js';
import scoreRenderer from './score.js';

class HarmoCodeApp {
    constructor() {
        // App State
        this.currentOctaveBase = 4; // C4 to C6 as default octave view
        this.recordedNotes = [];
        this.analysisResult = null;
        this.bpm = 120;
        this.recordingTimerInterval = null;
        this.recordingTimeElapsed = 0;
        this.activeTrackId = null;
        this.mouseIsDown = false;

        // MIDI key map mapping characters to MIDI notes based on dynamic octave base
        this.keyboardMap = {
            // White Keys
            'a': 60,  // C4
            's': 62,  // D4
            'd': 64,  // E4
            'f': 65,  // F4
            'g': 67,  // G4
            'h': 69,  // A4
            'j': 71,  // B4
            'k': 72,  // C5
            'l': 74,  // D5
            ';': 76,  // E5
            "'": 77,  // F5
            'z': 79,  // G5
            'x': 81,  // A5
            'c': 83,  // B5
            'v': 84,  // C6
            
            // Black Keys
            'w': 61,  // C#4
            'e': 63,  // D#4
            't': 66,  // F#4
            'y': 68,  // G#4
            'u': 70,  // A#4
            'o': 73,  // C#5
            'p': 75,  // D#5
            '[': 78,  // F#5
            ']': 80,  // G#5
            '\\': 82  // A#5
        };

        // Standard labels of pitch classes
        this.pitchLabelMap = {
            0: 'C', 1: 'C#', 2: 'D', 3: 'D#', 4: 'E', 5: 'F', 6: 'F#', 7: 'G', 8: 'G#', 9: 'A', 10: 'A#', 11: 'B'
        };

        // Cache currently pressed keyboard keys to prevent repeated browser trigger events
        this.pressedKeys = {};
    }

    /**
     * Start the application and bind UI elements
     */
    init() {
        this.cacheDOM();
        this.renderPiano();
        this.bindEvents();
        this.updateLibraryUI();
        
        // Start live visualizer immediately
        audioEngine.startVisualizer(this.dom.visualizerCanvas);
        
        // Set canvas sizing dynamically
        this.resizeVisualizer();
        window.addEventListener('resize', () => {
            this.resizeVisualizer();
            // Re-render sheet music dynamically on window resize
            if (this.analysisResult && this.recordedNotes.length > 0) {
                this.renderScore();
            }
        });
    }

    /**
     * Cache all primary DOM elements
     */
    cacheDOM() {
        this.dom = {
            pianoContainer: document.getElementById('piano-keys-container'),
            visualizerCanvas: document.getElementById('visualizer-canvas'),
            btnOctaveDown: document.getElementById('btn-octave-down'),
            btnOctaveUp: document.getElementById('btn-octave-up'),
            currentOctaveDisplay: document.getElementById('current-octave-display'),
            selectSynthType: document.getElementById('synth-type'),
            inputBpm: document.getElementById('input-bpm'),
            bpmValue: document.getElementById('bpm-value'),
            btnMetronome: document.getElementById('btn-metronome'),
            btnRecord: document.getElementById('btn-record'),
            recordingStatus: document.getElementById('recording-status'),
            recordingTime: document.getElementById('recording-time'),
            chordsBadgesContainer: document.getElementById('chords-badges-container'),
            sheetMusicContainer: document.getElementById('sheet-music-container'),
            analysisSummaryBox: document.getElementById('analysis-summary-box'),
            statEstimatedKey: document.getElementById('stat-estimated-key'),
            statTotalMeasures: document.getElementById('stat-total-measures'),
            statTotalNotes: document.getElementById('stat-total-notes'),
            playbackControlsBar: document.getElementById('playback-controls-bar'),
            btnPlayMelody: document.getElementById('btn-play-melody'),
            btnPlayHarmony: document.getElementById('btn-play-harmony'),
            btnStopPlayback: document.getElementById('btn-stop-playback'),
            btnSaveTrack: document.getElementById('btn-save-track'),
            savedTracksList: document.getElementById('saved-tracks-list'),
            saveModal: document.getElementById('save-modal'),
            inputTrackTitle: document.getElementById('input-track-title'),
            btnModalCancel: document.getElementById('btn-modal-cancel'),
            btnModalConfirm: document.getElementById('btn-modal-confirm'),
            chkKeyLabels: document.getElementById('chk-key-labels')
        };
    }

    /**
     * Sets proper dimensions for Audio Visualizer
     */
    resizeVisualizer() {
        const dpr = window.devicePixelRatio || 1;
        const rect = this.dom.visualizerCanvas.parentNode.getBoundingClientRect();
        this.dom.visualizerCanvas.width = rect.width * dpr;
        this.dom.visualizerCanvas.height = 60 * dpr;
    }

    /**
     * Generate and render virtual keys (25 Keys: C4 to C6)
     */
    renderPiano() {
        this.dom.pianoContainer.innerHTML = '';
        
        // Define sequence of keys inside octave: C (w), C# (b), D (w), D# (b), E (w), F (w), F# (b), G (w), G# (b), A (w), A# (b), B (w)
        const keyPattern = [
            { type: 'white', pc: 0 }, // C
            { type: 'black', pc: 1 }, // C#
            { type: 'white', pc: 2 }, // D
            { type: 'black', pc: 3 }, // D#
            { type: 'white', pc: 4 }, // E
            { type: 'white', pc: 5 }, // F
            { type: 'black', pc: 6 }, // F#
            { type: 'white', pc: 7 }, // G
            { type: 'black', pc: 8 }, // G#
            { type: 'white', pc: 9 }, // A
            { type: 'black', pc: 10 }, // A#
            { type: 'white', pc: 11 }  // B
        ];

        const notesList = [];
        
        // Construct 2 octaves C(base) -> B(base+1) + C(base+2)
        const baseOctave = this.currentOctaveBase;
        
        // Octave 1
        keyPattern.forEach(item => {
            const midi = (baseOctave + 1) * 12 + item.pc;
            notesList.push({ midi, type: item.type });
        });
        
        // Octave 2
        keyPattern.forEach(item => {
            const midi = (baseOctave + 2) * 12 + item.pc;
            notesList.push({ midi, type: item.type });
        });

        // Last high tonic note (e.g. C6 if starting from C4)
        notesList.push({ midi: (baseOctave + 3) * 12, type: 'white' });

        // Generate HTML
        notesList.forEach(note => {
            const keyEl = document.createElement('div');
            keyEl.className = `key ${note.type}`;
            keyEl.dataset.midi = note.midi;
            
            // Generate standard short pitch label (e.g. C4, F#5)
            const pitchClass = note.midi % 12;
            const octaveNum = Math.floor(note.midi / 12) - 1;
            const pitchLabel = this.pitchLabelMap[pitchClass] + octaveNum;
            
            // Find keyboard shortcut key mapping
            let keyboardHint = '';
            Object.entries(this.keyboardMap).forEach(([char, mappedMidi]) => {
                // Adjust mapped key with current octave offset dynamically
                const relativeMidi = mappedMidi + (this.currentOctaveBase - 4) * 12;
                if (relativeMidi === note.midi) {
                    keyboardHint = char.toUpperCase();
                }
            });

            // Key UI Overlays
            const labelEl = document.createElement('span');
            labelEl.className = 'key-label';
            labelEl.textContent = pitchLabel;
            keyEl.appendChild(labelEl);

            if (keyboardHint) {
                const hintEl = document.createElement('span');
                hintEl.className = 'keyboard-hint';
                hintEl.textContent = keyboardHint;
                keyEl.appendChild(hintEl);
            }

            // Append to keyboard
            this.dom.pianoContainer.appendChild(keyEl);
        });

        // Hide key labels if unchecked
        this.toggleKeyLabelsDisplay();
        
        // Re-bind mouse and touch triggers to newly rendered DOM elements
        this.bindPianoKeyEvents();
    }

    /**
     * Bind core click triggers
     */
    bindEvents() {
        // Octave selection
        this.dom.btnOctaveDown.addEventListener('click', () => {
            if (this.currentOctaveBase > 2) {
                this.currentOctaveBase--;
                this.updateOctaveUI();
            }
        });

        this.dom.btnOctaveUp.addEventListener('click', () => {
            if (this.currentOctaveBase < 5) {
                this.currentOctaveBase++;
                this.updateOctaveUI();
            }
        });

        // Synth Type
        this.dom.selectSynthType.addEventListener('change', (e) => {
            audioEngine.setSynthType(e.target.value);
        });

        // BPM slider
        this.dom.inputBpm.addEventListener('input', (e) => {
            this.bpm = parseInt(e.target.value);
            this.dom.bpmValue.textContent = this.bpm;
            
            // Adjust metronome in real-time if active
            if (recorder.isMetronomeActive) {
                recorder.startMetronome();
            }
        });

        // Metronome Button
        this.dom.btnMetronome.addEventListener('click', () => {
            const isActive = recorder.toggleMetronome(this.bpm);
            this.dom.btnMetronome.style.background = isActive ? 'rgba(139,92,246,0.2)' : '';
            this.dom.btnMetronome.style.borderColor = isActive ? 'var(--accent-color)' : '';
        });

        // Metronome flashing callback hook
        recorder.setMetronomeCallback((beat) => {
            this.dom.btnMetronome.style.transform = 'scale(1.15)';
            setTimeout(() => {
                this.dom.btnMetronome.style.transform = 'none';
            }, 100);
        });

        // Key labels checkbox toggle
        this.dom.chkKeyLabels.addEventListener('change', () => {
            this.toggleKeyLabelsDisplay();
        });

        // Recording button click
        this.dom.btnRecord.addEventListener('click', () => {
            this.toggleRecording();
        });

        // Playback Actions
        this.dom.btnPlayMelody.addEventListener('click', () => {
            this.playBacktrack(false);
        });

        this.dom.btnPlayHarmony.addEventListener('click', () => {
            this.playBacktrack(true);
        });

        this.dom.btnStopPlayback.addEventListener('click', () => {
            recorder.stopPlayback();
        });

        // Save Track Dialog triggers
        this.dom.btnSaveTrack.addEventListener('click', () => {
            this.dom.inputTrackTitle.value = `즉흥 멜로디 #${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}`;
            this.dom.saveModal.classList.add('active');
        });

        this.dom.btnModalCancel.addEventListener('click', () => {
            this.dom.saveModal.classList.remove('active');
        });

        this.dom.btnModalConfirm.addEventListener('click', () => {
            this.saveAnalyzedTrack();
        });

        // Window Mouse Capture to release stuck keys when dragging mouse outside piano boundary
        window.addEventListener('mousedown', () => { this.mouseIsDown = true; });
        window.addEventListener('mouseup', () => { 
            this.mouseIsDown = false;
            // Stop notes triggered by dragging if mouse released
            this.releaseAllStuckMouseNotes();
        });

        // Keyboard inputs
        window.addEventListener('keydown', (e) => {
            // Ignore if user is writing in modal inputs
            if (document.activeElement === this.dom.inputTrackTitle) return;
            
            const key = e.key.toLowerCase();
            if (this.keyboardMap[key] !== undefined && !this.pressedKeys[key]) {
                this.pressedKeys[key] = true;
                
                // Adjust note according to octave offset dynamically
                const relativeMidi = this.keyboardMap[key] + (this.currentOctaveBase - 4) * 12;
                this.noteOn(relativeMidi);
                this.highlightKey(relativeMidi, true);
            }
        });

        window.addEventListener('keyup', (e) => {
            const key = e.key.toLowerCase();
            if (this.keyboardMap[key] !== undefined) {
                delete this.pressedKeys[key];
                
                const relativeMidi = this.keyboardMap[key] + (this.currentOctaveBase - 4) * 12;
                this.noteOff(relativeMidi);
                this.highlightKey(relativeMidi, false);
            }
        });
    }

    /**
     * Bind click and mouse drag trigger gestures for newly rendered keys
     */
    bindPianoKeyEvents() {
        const keys = this.dom.pianoContainer.querySelectorAll('.key');
        
        keys.forEach(keyEl => {
            const midi = parseInt(keyEl.dataset.midi);
            
            // Mouse interactions
            keyEl.addEventListener('mousedown', (e) => {
                e.preventDefault();
                audioEngine.init(); // ensure active context
                this.noteOn(midi);
                this.highlightKey(midi, true);
            });

            keyEl.addEventListener('mouseenter', () => {
                // Drag-and-play feature
                if (this.mouseIsDown) {
                    this.noteOn(midi);
                    this.highlightKey(midi, true);
                }
            });

            keyEl.addEventListener('mouseup', () => {
                this.noteOff(midi);
                this.highlightKey(midi, false);
            });

            keyEl.addEventListener('mouseleave', () => {
                this.noteOff(midi);
                this.highlightKey(midi, false);
            });

            // Touch interactions
            keyEl.addEventListener('touchstart', (e) => {
                e.preventDefault();
                audioEngine.init();
                this.noteOn(midi);
                this.highlightKey(midi, true);
            });

            keyEl.addEventListener('touchend', (e) => {
                e.preventDefault();
                this.noteOff(midi);
                this.highlightKey(midi, false);
            });
        });
    }

    /**
     * Show/Hide key overlay labels based on checkbox status
     */
    toggleKeyLabelsDisplay() {
        const show = this.dom.chkKeyLabels.checked;
        const labels = this.dom.pianoContainer.querySelectorAll('.key-label, .keyboard-hint');
        labels.forEach(el => {
            el.style.opacity = show ? '' : '0';
        });
    }

    /**
     * Key range label updates
     */
    updateOctaveUI() {
        const startLabel = this.pitchLabelMap[0] + (this.currentOctaveBase);
        const endLabel = this.pitchLabelMap[0] + (this.currentOctaveBase + 2);
        this.dom.currentOctaveDisplay.textContent = `${startLabel} - ${endLabel}`;
        
        // Redraw keys to update pitch class mappings and shortcuts overlay
        this.renderPiano();
    }

    /**
     * Trigger Sound note ON
     */
    noteOn(midi) {
        audioEngine.startNote(midi);
        if (recorder.isRecording) {
            recorder.recordNoteStart(midi);
        }
    }

    /**
     * Trigger Sound note OFF
     */
    noteOff(midi) {
        audioEngine.stopNote(midi);
        if (recorder.isRecording) {
            recorder.recordNoteEnd(midi);
        }
    }

    /**
     * Highlighting keys visually with premium neon glows
     */
    highlightKey(midi, isActive) {
        const keyEl = this.dom.pianoContainer.querySelector(`.key[data-midi="${midi}"]`);
        if (keyEl) {
            if (isActive) {
                keyEl.classList.add('active');
            } else {
                keyEl.classList.remove('active');
            }
        }
    }

    /**
     * Instantly stops any active mouse sound notes
     */
    releaseAllStuckMouseNotes() {
        const keys = this.dom.pianoContainer.querySelectorAll('.key.active');
        keys.forEach(k => {
            const midi = parseInt(k.dataset.midi);
            this.noteOff(midi);
            this.highlightKey(midi, false);
        });
    }

    /**
     * Record Control Toggle
     */
    toggleRecording() {
        if (!recorder.isRecording) {
            // STOP current playback if playing
            if (recorder.isPlaying) recorder.stopPlayback();
            
            // 1. START recording
            recorder.startRecording(this.bpm);
            
            // UI States
            this.dom.btnRecord.innerHTML = '<i data-lucide="square"></i> 녹음 중지 및 화성 분석';
            this.dom.btnRecord.className = 'btn btn-danger';
            lucide.createIcons(); // reload icons
            
            this.dom.recordingStatus.classList.add('active');
            
            // Start elapsed time counting timer
            this.recordingTimeElapsed = 0;
            this.dom.recordingTime.textContent = '녹음 중... 00:00';
            
            this.recordingTimerInterval = setInterval(() => {
                this.recordingTimeElapsed++;
                const min = Math.floor(this.recordingTimeElapsed / 60).toString().padStart(2, '0');
                const sec = (this.recordingTimeElapsed % 60).toString().padStart(2, '0');
                this.dom.recordingTime.textContent = `녹음 중... ${min}:${sec}`;
            }, 1000);
            
            // Clear previous score & panels
            this.dom.chordsBadgesContainer.innerHTML = '';
            this.dom.sheetMusicContainer.innerHTML = `
                <div class="sheet-placeholder">
                    <div class="spinner"></div>
                    <p style="margin-top: 0.5rem;">연주를 실시간 녹음하고 있습니다. 편하게 건반을 눌러보세요!</p>
                </div>
            `;
            this.dom.analysisSummaryBox.style.display = 'none';
            this.dom.playbackControlsBar.style.display = 'none';
            
        } else {
            // 2. STOP recording
            const notes = recorder.stopRecording();
            this.recordedNotes = notes;
            
            // Clear Timer
            clearInterval(this.recordingTimerInterval);
            this.dom.recordingStatus.classList.remove('active');
            
            // Reset Button
            this.dom.btnRecord.innerHTML = '<i data-lucide="mic"></i> 연주 녹음 시작';
            this.dom.btnRecord.className = 'btn btn-primary';
            lucide.createIcons();
            
            // Run Analysis
            this.runAnalysis(notes);
        }
    }

    /**
     * Run Chord Analysis & Key Estimation
     */
    runAnalysis(notes) {
        if (!notes || notes.length === 0) {
            this.dom.sheetMusicContainer.innerHTML = `
                <div class="sheet-placeholder">
                    <i data-lucide="music-2"></i>
                    <p>녹음된 연주 음표가 없습니다.<br>건반을 충분히 연주한 후 중지해 주세요!</p>
                </div>
            `;
            return;
        }

        // Run analyzer
        this.analysisResult = analyzer.analyze(notes, this.bpm);
        this.activeTrackId = null; // Unsaved state
        
        // Update stats UI
        this.dom.statEstimatedKey.textContent = this.analysisResult.estimatedKey;
        this.dom.statTotalMeasures.textContent = this.analysisResult.totalMeasures;
        this.dom.statTotalNotes.textContent = this.analysisResult.notesCount;
        this.dom.analysisSummaryBox.style.display = '';
        
        // Show playback controls
        this.dom.playbackControlsBar.style.display = '';
        this.dom.btnSaveTrack.style.display = ''; // Show save button
        
        // Render chord badges
        this.renderChordBadges();
        
        // Render score SVG
        this.renderScore();
    }

    /**
     * Renders recommended chord badge array
     */
    renderChordBadges() {
        this.dom.chordsBadgesContainer.innerHTML = '';
        
        // Make unique chords list
        const uniqueChords = [];
        this.analysisResult.chords.forEach(c => {
            if (!uniqueChords.includes(c.chord)) {
                uniqueChords.push(c.chord);
            }
        });
        
        uniqueChords.forEach(chord => {
            const badge = document.createElement('span');
            badge.className = 'chord-badge';
            badge.textContent = chord;
            this.dom.chordsBadgesContainer.appendChild(badge);
        });
    }

    /**
     * Render SVG sheet music via score renderer module
     */
    renderScore() {
        scoreRenderer.renderSheetMusic(
            'sheet-music-container',
            this.recordedNotes,
            this.analysisResult.estimatedKey,
            this.analysisResult.chords,
            this.bpm
        );
    }

    /**
     * Trigger note playback sequences
     * @param {boolean} includeHarmony 
     */
    playBacktrack(includeHarmony) {
        if (this.recordedNotes.length === 0) return;
        
        // UI states
        this.dom.btnPlayMelody.disabled = true;
        this.dom.btnPlayHarmony.disabled = true;
        this.dom.btnStopPlayback.style.display = '';
        
        const onPlaybackFinished = () => {
            this.dom.btnPlayMelody.disabled = false;
            this.dom.btnPlayHarmony.disabled = false;
            this.dom.btnStopPlayback.style.display = 'none';
            
            // Reset highlighting on all keys
            const activeKeys = this.dom.pianoContainer.querySelectorAll('.key.active');
            activeKeys.forEach(k => k.classList.remove('active'));
        };

        const onActiveNoteChange = (midi, isActive) => {
            this.highlightKey(midi, isActive);
        };

        if (includeHarmony) {
            recorder.playNotesWithHarmony(
                this.recordedNotes,
                this.analysisResult.chords,
                this.bpm,
                onPlaybackFinished,
                onActiveNoteChange
            );
        } else {
            recorder.playNotes(
                this.recordedNotes,
                onPlaybackFinished,
                onActiveNoteChange
            );
        }
    }

    /**
     * Save currently analyzed track details to local database (localStorage)
     */
    saveAnalyzedTrack() {
        const title = this.dom.inputTrackTitle.value.trim();
        if (!title) return;

        const savedTrack = recorder.saveTrack(
            title,
            this.bpm,
            this.recordedNotes,
            this.analysisResult.estimatedKey,
            this.analysisResult.totalMeasures,
            this.analysisResult.chords
        );

        this.activeTrackId = savedTrack.id;
        this.dom.saveModal.classList.remove('active');
        this.dom.btnSaveTrack.style.display = 'none'; // Saved! Hide save trigger
        
        // Refresh library list
        this.updateLibraryUI();
    }

    /**
     * Refresh sidebar list of saved tracks
     */
    updateLibraryUI() {
        const tracks = recorder.getSavedTracks();
        this.dom.savedTracksList.innerHTML = '';

        if (tracks.length === 0) {
            this.dom.savedTracksList.innerHTML = `
                <div class="empty-tracks-msg">저장된 연주곡이 없습니다.<br>건반을 연주해 녹음해보세요!</div>
            `;
            return;
        }

        tracks.forEach(track => {
            const trackEl = document.createElement('div');
            trackEl.className = `track-item ${this.activeTrackId === track.id ? 'active' : ''}`;
            
            const dateStr = new Date(track.date).toLocaleDateString();
            
            trackEl.innerHTML = `
                <div class="track-info">
                    <span class="track-name">${track.title}</span>
                    <span class="track-meta">${dateStr} • ${track.estimatedKey} • ${track.notes.length}음</span>
                </div>
                <button class="track-delete-btn" data-id="${track.id}" title="곡 삭제">
                    <i data-lucide="trash-2"></i>
                </button>
            `;

            // Bind click loading to the info panel
            trackEl.querySelector('.track-info').addEventListener('click', () => {
                this.loadTrack(track.id);
            });

            // Bind delete click
            trackEl.querySelector('.track-delete-btn').addEventListener('click', (e) => {
                e.stopPropagation();
                if (confirm('이 연주곡을 라이브러리에서 정말 삭제하시겠습니까?')) {
                    recorder.deleteTrack(track.id);
                    if (this.activeTrackId === track.id) {
                        this.clearActiveSession();
                    }
                    this.updateLibraryUI();
                }
            });

            this.dom.savedTracksList.appendChild(trackEl);
        });

        lucide.createIcons();
    }

    /**
     * Load a saved track from the library into current player session
     */
    loadTrack(trackId) {
        // Stop active playbacks
        recorder.stopPlayback();
        
        const tracks = recorder.getSavedTracks();
        const track = tracks.find(t => t.id === trackId);
        if (!track) return;

        this.activeTrackId = track.id;
        this.recordedNotes = track.notes;
        this.bpm = track.bpm;
        
        this.dom.inputBpm.value = this.bpm;
        this.dom.bpmValue.textContent = this.bpm;

        // Restore analysis results
        this.analysisResult = {
            estimatedKey: track.estimatedKey,
            totalMeasures: track.totalMeasures,
            notesCount: track.notes.length,
            chords: track.chords
        };

        // Render Chords & Score
        this.dom.statEstimatedKey.textContent = this.analysisResult.estimatedKey;
        this.dom.statTotalMeasures.textContent = this.analysisResult.totalMeasures;
        this.dom.statTotalNotes.textContent = this.analysisResult.notesCount;
        this.dom.analysisSummaryBox.style.display = '';
        
        this.dom.playbackControlsBar.style.display = '';
        this.dom.btnSaveTrack.style.display = 'none'; // Already saved
        
        this.renderChordBadges();
        this.renderScore();
        
        // Highlight active track
        this.updateLibraryUI();
    }

    /**
     * Clear all current active analysis & play sessions
     */
    clearActiveSession() {
        this.recordedNotes = [];
        this.analysisResult = null;
        this.activeTrackId = null;
        
        this.dom.chordsBadgesContainer.innerHTML = '';
        this.dom.sheetMusicContainer.innerHTML = `
            <div class="sheet-placeholder">
                <i data-lucide="music-2"></i>
                <p>연주를 마친 후 [녹음 중지 및 분석]을 눌러주세요.<br>이곳에 자동으로 실시간 악보와 어울리는 화성 코드가 생성됩니다.</p>
            </div>
        `;
        this.dom.analysisSummaryBox.style.display = 'none';
        this.dom.playbackControlsBar.style.display = 'none';
    }
}

// Instantiate and start app
const app = new HarmoCodeApp();
document.addEventListener('DOMContentLoaded', () => {
    app.init();
});
