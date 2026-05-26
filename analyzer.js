// Harmo-Code Harmonic Analysis and Chord Recommendation Engine (analyzer.js)

class HarmonicAnalyzer {
    constructor() {
        // Pitch class names (0 = C, 1 = C#, etc.)
        this.pitchNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
        
        // Define standard scales offsets
        this.scalePatterns = {
            major: [0, 2, 4, 5, 7, 9, 11],
            minor: [0, 2, 3, 5, 7, 8, 10]
        };

        // Diatonic Chords Definition relative to scale degrees
        // Formats: [degree_index, name_suffix, chord_semitones_offset_from_chord_root]
        // Major key chords: I, ii, iii, IV, V, vi, vii°
        this.diatonicMajorChords = [
            { degree: 0, suffix: '', type: 'major', triad: [0, 4, 7] },       // I (C)
            { degree: 1, suffix: 'm', type: 'minor', triad: [0, 3, 7] },      // ii (Dm)
            { degree: 2, suffix: 'm', type: 'minor', triad: [0, 3, 7] },      // iii (Em)
            { degree: 3, suffix: '', type: 'major', triad: [0, 4, 7] },       // IV (F)
            { degree: 4, suffix: '7', type: 'dominant', triad: [0, 4, 7, 10] }, // V7 (G7)
            { degree: 5, suffix: 'm', type: 'minor', triad: [0, 3, 7] },      // vi (Am)
            { degree: 6, suffix: 'dim', type: 'diminished', triad: [0, 3, 6] } // vii° (Bdim)
        ];

        // Natural Minor key chords: i, ii°, III, iv, v (or V), VI, VII
        this.diatonicMinorChords = [
            { degree: 0, suffix: 'm', type: 'minor', triad: [0, 3, 7] },      // i (Am)
            { degree: 1, suffix: 'dim', type: 'diminished', triad: [0, 3, 6] },// ii° (Bdim)
            { degree: 2, suffix: '', type: 'major', triad: [0, 4, 7] },       // III (C)
            { degree: 3, suffix: 'm', type: 'minor', triad: [0, 3, 7] },      // iv (Dm)
            { degree: 4, suffix: '7', type: 'dominant', triad: [0, 4, 7, 10] }, // V7 (E7 harmonic minor standard)
            { degree: 5, suffix: '', type: 'major', triad: [0, 4, 7] },       // VI (F)
            { degree: 6, suffix: '', type: 'major', triad: [0, 4, 7] }        // VII (G)
        ];
    }

    /**
     * Run full harmonic analysis on a recorded melody list
     * @param {Array} notes [{midi: number, start: number, end: number}]
     * @param {number} bpm
     * @returns {Object} { estimatedKey: string, chords: Array, totalMeasures: number }
     */
    analyze(notes, bpm) {
        if (!notes || notes.length === 0) {
            return {
                estimatedKey: 'C Major',
                chords: [],
                totalMeasures: 0,
                notesCount: 0
            };
        }

        // 1. Estimate global musical Key
        const estimatedKey = this.estimateKey(notes);
        
        // 2. Divide notes into Measures
        const secondsPerMeasure = (60 / bpm) * 4; // 4/4 박자 기준 마디당 시간
        const lastNote = notes.reduce((max, n) => n.end > max ? n.end : max, 0);
        
        // At least 1 measure, round up
        const totalMeasures = Math.max(1, Math.ceil(lastNote / secondsPerMeasure));
        
        // Group notes by measures
        const notesInMeasures = Array.from({ length: totalMeasures }, () => []);
        notes.forEach(note => {
            const measureIdx = Math.min(
                totalMeasures - 1,
                Math.floor(note.start / secondsPerMeasure)
            );
            notesInMeasures[measureIdx].push(note);
        });

        // 3. Recommended Chord Progression analysis per measure
        const chordsAnalysis = this.recommendChordsForMeasures(
            notesInMeasures, 
            estimatedKey, 
            secondsPerMeasure
        );

        return {
            estimatedKey: estimatedKey.name,
            totalMeasures: totalMeasures,
            notesCount: notes.length,
            chords: chordsAnalysis
        };
    }

    /**
     * Estimates key based on frequency and duration of pitch classes
     * @param {Array} notes 
     */
    estimateKey(notes) {
        // Collect pitch weights (duration * velocity/accent factor)
        const pitchWeights = Array(12).fill(0);
        notes.forEach(note => {
            const pc = note.midi % 12; // pitch class [0-11]
            const duration = note.end - note.start;
            
            // Add weights based on duration
            pitchWeights[pc] += duration;
        });

        // Test against all 24 keys (12 Major, 12 Natural Minor)
        let bestKey = null;
        let highestScore = -1;

        for (let root = 0; root < 12; root++) {
            // Test Major Scale
            const majorNotes = this.scalePatterns.major.map(offset => (root + offset) % 12);
            let majorScore = 0;
            majorNotes.forEach(notePC => {
                majorScore += pitchWeights[notePC];
            });

            // Accent Tonic and Dominant degrees
            majorScore += pitchWeights[root] * 0.5; // Tonic weight
            majorScore += pitchWeights[(root + 7) % 12] * 0.3; // Dominant weight

            if (majorScore > highestScore) {
                highestScore = majorScore;
                bestKey = { root, type: 'major', name: `${this.pitchNames[root]} Major` };
            }

            // Test Minor Scale
            const minorNotes = this.scalePatterns.minor.map(offset => (root + offset) % 12);
            let minorScore = 0;
            minorNotes.forEach(notePC => {
                minorScore += pitchWeights[notePC];
            });

            // Accent Tonic and Dominant degrees
            minorScore += pitchWeights[root] * 0.5; 
            minorScore += pitchWeights[(root + 7) % 12] * 0.3;

            if (minorScore > highestScore) {
                highestScore = minorScore;
                bestKey = { root, type: 'minor', name: `${this.pitchNames[root]} Minor` };
            }
        }

        return bestKey;
    }

    /**
     * Evaluates notes inside each measure to recommend diatonic chords
     */
    recommendChordsForMeasures(notesInMeasures, estimatedKey, secondsPerMeasure) {
        const keyRoot = estimatedKey.root;
        const isMinor = estimatedKey.type === 'minor';
        const chordTemplates = isMinor ? this.diatonicMinorChords : this.diatonicMajorChords;
        const scaleOffsets = isMinor ? this.scalePatterns.minor : this.scalePatterns.major;
        
        const recommendedChords = [];
        let previousChordName = null;

        for (let measureIdx = 0; measureIdx < notesInMeasures.length; measureIdx++) {
            const measureNotes = notesInMeasures[measureIdx];
            
            // 1. If measure is empty, extend previous measure's chord or use Tonic
            if (measureNotes.length === 0) {
                const emptyChordName = previousChordName || (isMinor ? `${this.pitchNames[keyRoot]}m` : this.pitchNames[keyRoot]);
                const emptyChordMidi = this.getChordMidiVoicing(emptyChordName);
                recommendedChords.push({
                    measure: measureIdx,
                    chord: emptyChordName,
                    midi: emptyChordMidi
                });
                continue;
            }

            // 2. Score diatonic chords based on notes inside this measure
            let bestChord = null;
            let highestChordScore = -1;

            chordTemplates.forEach(template => {
                // Find absolute root pitch class of this diatonic chord degree
                const chordRootPC = (keyRoot + scaleOffsets[template.degree]) % 12;
                
                // Get absolute pitch classes of the triad tones
                const chordTriadPCs = template.triad.map(offset => (chordRootPC + offset) % 12);
                
                let score = 0;

                measureNotes.forEach(note => {
                    const notePC = note.midi % 12;
                    const duration = note.end - note.start;
                    const measureOffset = note.start % secondsPerMeasure;
                    
                    // Match rating
                    if (chordTriadPCs.includes(notePC)) {
                        let weight = duration;
                        
                        // Add weight if note falls on primary strong beats (Beat 1: offset near 0, Beat 3: offset near half)
                        if (measureOffset < 0.25 || Math.abs(measureOffset - (secondsPerMeasure / 2)) < 0.25) {
                            weight *= 1.8;
                        }
                        
                        // Stronger weight if note matches chord root
                        if (notePC === chordRootPC) {
                            weight *= 1.4;
                        }

                        score += weight;
                    }
                });

                // Harmonic transition logic (natural flow weight)
                const chordName = this.pitchNames[chordRootPC] + template.suffix;
                if (previousChordName) {
                    // Cadence weight (V7 -> I, or ii -> V7 -> I)
                    if (previousChordName.endsWith('7') && chordName === this.pitchNames[keyRoot]) {
                        score += 0.3; // resolution weight
                    }
                    if (previousChordName === chordName) {
                        score += 0.2; // continuity weight
                    }
                } else {
                    // First measure prefers Tonic (I)
                    if (template.degree === 0) score += 0.4;
                }

                if (score > highestChordScore) {
                    highestChordScore = score;
                    bestChord = chordName;
                }
            });

            // 3. Fallback: If no scoring could be achieved, pick the Tonic (I) or Dominant (V)
            if (!bestChord) {
                bestChord = isMinor ? `${this.pitchNames[keyRoot]}m` : this.pitchNames[keyRoot];
            }

            previousChordName = bestChord;
            const chordMidi = this.getChordMidiVoicing(bestChord);
            
            recommendedChords.push({
                measure: measureIdx,
                chord: bestChord,
                midi: chordMidi
            });
        }

        return recommendedChords;
    }

    /**
     * Resolves chord string to absolute backing MIDI notes (Voicing for accompaniment)
     * e.g., "C" -> [C3, G3, C4, E4] -> [48, 55, 60, 64]
     * @param {string} chordName 
     */
    getChordMidiVoicing(chordName) {
        // Parse root pitch and quality
        let rootStr = '';
        let quality = 'major'; // 'major', 'minor', 'dominant', 'diminished'
        
        if (chordName.startsWith('C#') || chordName.startsWith('D#') || chordName.startsWith('F#') || chordName.startsWith('G#') || chordName.startsWith('A#')) {
            rootStr = chordName.substring(0, 2);
        } else {
            rootStr = chordName.substring(0, 1);
        }

        const suffix = chordName.substring(rootStr.length);
        if (suffix === 'm') quality = 'minor';
        else if (suffix === '7') quality = 'dominant';
        else if (suffix === 'dim') quality = 'diminished';

        const rootPC = this.pitchNames.indexOf(rootStr);
        if (rootPC === -1) return [48, 52, 55]; // fallback C3-E3-G3

        // Base MIDI octave 3 (range 48-59) for backing pads
        let baseMidi = 48 + rootPC;
        if (baseMidi > 59) baseMidi -= 12; // Keep backing notes in compact octave 3

        let triadOffsets = [0, 4, 7]; // major
        if (quality === 'minor') triadOffsets = [0, 3, 7];
        else if (quality === 'dominant') triadOffsets = [0, 4, 7, 10];
        else if (quality === 'diminished') triadOffsets = [0, 3, 6];

        // Generate open voicing for beautiful backing pad sound: Root, 5th, octave, and 3rd above octave
        // e.g. C -> [C3, G3, C4, E4] -> [48, 55, 60, 64]
        // This avoids muddy bass chords!
        const chordNotes = [];
        
        // 1. Bass root note (very low, octave 2 or 3)
        chordNotes.push(baseMidi); 
        
        // 2. Fifth interval above root
        const fifthOffset = quality === 'diminished' ? 6 : 7;
        chordNotes.push(baseMidi + fifthOffset);
        
        // 3. Octave root
        chordNotes.push(baseMidi + 12);
        
        // 4. Third interval above octave (which is octave + 3rd)
        const thirdOffset = quality === 'minor' || quality === 'diminished' ? 15 : 16;
        chordNotes.push(baseMidi + thirdOffset);

        return chordNotes;
    }
}

// window 전역 객체에 바인딩하여 file:// 프로토콜에서의 CORS 우회 지원
window.analyzer = new HarmonicAnalyzer();

