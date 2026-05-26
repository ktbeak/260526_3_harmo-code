// Harmo-Code VexFlow Sheet Music Render Engine (score.js)

class SheetMusicRenderer {
    constructor() {
        this.pitchNamesMap = {
            0: 'c', 1: 'c#', 2: 'd', 3: 'd#', 4: 'e', 5: 'f', 6: 'f#', 7: 'g', 8: 'g#', 9: 'a', 10: 'a#', 11: 'b'
        };
    }

    /**
     * Map MIDI Note number to VexFlow pitch key format (e.g., 60 -> "c/4", 61 -> "c#/4")
     * @param {number} midiNumber 
     */
    midiToVexKey(midiNumber) {
        const octave = Math.floor(midiNumber / 12) - 1;
        const pitchClass = midiNumber % 12;
        const noteName = this.pitchNamesMap[pitchClass];
        return `${noteName}/${octave}`;
    }

    /**
     * Parse estimated key name to VexFlow Key Signature format
     * @param {string} estimatedKey e.g. "C Major", "A Minor"
     */
    getKeySignature(estimatedKey) {
        if (!estimatedKey) return 'C';
        const parts = estimatedKey.split(' ');
        let root = parts[0];
        const type = parts[1]; // "Major" or "Minor"
        
        // VexFlow uses minor suffix 'm' for minor keys
        if (type.toLowerCase() === 'minor') {
            return `${root}m`;
        }
        return root;
    }

    /**
     * Quantize melody notes into structured notes/rests inside 8 slots per measure (8th-note grid)
     * 1 measure = 4 beats = 8 slots (0.5 beats per slot in 4/4 time signature)
     */
    quantizeMeasure(measureNotes, secondsPerMeasure, measureStartAbsoluteTime) {
        const slotsCount = 8; // 8th note resolution grid
        const slotDuration = secondsPerMeasure / slotsCount; // seconds per 8th note slot
        
        // 1. Initialize grid slots
        // Each slot: null = empty (rest candidate), object = note playing
        const grid = Array(slotsCount).fill(null);
        
        measureNotes.forEach(note => {
            // Find start and end slot indices relative to this measure
            const startRelSec = Math.max(0, note.start - measureStartAbsoluteTime);
            const endRelSec = Math.max(0, note.end - measureStartAbsoluteTime);
            
            const startSlot = Math.min(slotsCount - 1, Math.floor(startRelSec / slotDuration));
            const endSlot = Math.min(slotsCount, Math.ceil(endRelSec / slotDuration));
            
            // Assign note to its matching slot span
            for (let i = startSlot; i < endSlot; i++) {
                if (i >= 0 && i < slotsCount) {
                    // Save note detail (overwrite or keep lowest midi if overlap)
                    if (!grid[i] || note.midi < grid[i].midi) {
                        grid[i] = {
                            midi: note.midi,
                            isStart: (i === startSlot)
                        };
                    }
                }
            }
        });

        // 2. Synthesize slots into VexFlow notes
        const VF = Vex.Flow;
        const staveNotes = [];
        let i = 0;

        while (i < slotsCount) {
            const current = grid[i];
            
            if (current === null) {
                // Determine duration of consecutive rest slots
                let restLength = 1;
                while (i + restLength < slotsCount && grid[i + restLength] === null) {
                    restLength++;
                }
                
                // Map rest slots span to VexFlow rest durations
                // 8 slots (whole rest), 4 slots (half rest), 2 slots (quarter rest), 1 slot (8th rest)
                const restNotes = this.createVexRests(restLength, VF);
                staveNotes.push(...restNotes);
                i += restLength;
            } else {
                // Determine length of continuous note playing
                const currentMidi = current.midi;
                let noteLength = 1;
                
                while (i + noteLength < slotsCount && 
                       grid[i + noteLength] !== null && 
                       grid[i + noteLength].midi === currentMidi && 
                       !grid[i + noteLength].isStart) {
                    noteLength++;
                }
                
                // Map notes span to VexFlow Note durations
                const vexNotes = this.createVexNotes(currentMidi, noteLength, VF);
                staveNotes.push(...vexNotes);
                i += noteLength;
            }
        }

        return staveNotes;
    }

    /**
     * Map consecutive empty slots to VexFlow Rest Note structures
     */
    createVexRests(slotsSpan, VF) {
        const rests = [];
        let remaining = slotsSpan;
        
        while (remaining > 0) {
            if (remaining >= 8) {
                rests.push(new VF.StaveNote({ keys: ['b/4'], duration: 'wr' }));
                remaining -= 8;
            } else if (remaining >= 4) {
                rests.push(new VF.StaveNote({ keys: ['b/4'], duration: 'hr' }));
                remaining -= 4;
            } else if (remaining >= 2) {
                rests.push(new VF.StaveNote({ keys: ['b/4'], duration: 'qr' }));
                remaining -= 2;
            } else {
                rests.push(new VF.StaveNote({ keys: ['b/4'], duration: '8r' }));
                remaining -= 1;
            }
        }
        return rests;
    }

    /**
     * Map consecutive note slots to VexFlow Note structures with proper pitch keys
     */
    createVexNotes(midiNumber, slotsSpan, VF) {
        const notes = [];
        let remaining = slotsSpan;
        const vexKey = this.midiToVexKey(midiNumber);
        
        while (remaining > 0) {
            let durationStr = '8';
            let slotsConsumed = 1;
            
            if (remaining >= 8) {
                durationStr = 'w';
                slotsConsumed = 8;
            } else if (remaining >= 4) {
                durationStr = 'h';
                slotsConsumed = 4;
            } else if (remaining >= 2) {
                durationStr = 'q';
                slotsConsumed = 2;
            } else {
                durationStr = '8';
                slotsConsumed = 1;
            }
            
            const noteObj = new VF.StaveNote({ 
                keys: [vexKey], 
                duration: durationStr 
            });

            // Add accidentals if black key (has "#" in pitch name)
            if (vexKey.includes('#')) {
                noteObj.addModifier(new VF.Accidental('#'));
            }
            
            notes.push(noteObj);
            remaining -= slotsConsumed;
        }
        return notes;
    }

    /**
     * Render beautiful multi-line sheet music using VexFlow
     * @param {string} containerId Element ID of SVG parent container
     * @param {Array} notes Recorded Notes
     * @param {string} estimatedKey Determined key signature (e.g. "C Major")
     * @param {Array} chordsByMeasure Analyzed chords
     * @param {number} bpm
     */
    renderSheetMusic(containerId, notes, estimatedKey, chordsByMeasure, bpm) {
        const container = document.getElementById(containerId);
        if (!container) return;
        
        // Clear previous SVG
        container.innerHTML = '';
        
        const VF = Vex.Flow;
        const secondsPerMeasure = (60 / bpm) * 4;
        const totalMeasures = chordsByMeasure.length;
        
        // Design parameters
        const staveWidth = 350; // Width of 1 measure
        const staveHeight = 130; // Height of stave line
        const leftMargin = 30;
        const topMargin = 50;
        const containerWidth = container.clientWidth || 800;
        
        // Calculate dynamic columns per line
        const maxCols = Math.max(1, Math.floor((containerWidth - 50) / staveWidth));
        const totalRows = Math.ceil(totalMeasures / maxCols);
        
        // Set container dynamic sizing
        const actualWidth = Math.max(containerWidth, maxCols * staveWidth + 60);
        const actualHeight = totalRows * staveHeight + 100;
        
        // Create SVG Renderer
        const renderer = new VF.Renderer(container, VF.Renderer.Backends.SVG);
        renderer.resize(actualWidth, actualHeight);
        
        const context = renderer.getContext();
        
        // Apply dark-theme styled font and line options (optional premium layout)
        context.setFont('Inter', 10, 'normal');
        
        let currentX = leftMargin;
        let currentY = topMargin;
        
        for (let m = 0; m < totalMeasures; m++) {
            // Check for line wrapping
            if (m > 0 && m % maxCols === 0) {
                currentX = leftMargin;
                currentY += staveHeight;
            }
            
            // 1. Create Stave
            const stave = new VF.Stave(currentX, currentY, staveWidth);
            
            // Add Clef and Key Signature on the very first stave of each row
            if (m % maxCols === 0) {
                stave.addClef('treble');
                stave.addKeySignature(this.getKeySignature(estimatedKey));
            }
            
            // Add Time signature on the very first measure of the song
            if (m === 0) {
                stave.addTimeSignature('4/4');
            }
            
            stave.setContext(context).draw();
            
            // 2. Add Recommended Chord Annotation on top of the Stave
            const chordInfo = chordsByMeasure[m];
            if (chordInfo && chordInfo.chord) {
                const chordSymbol = chordInfo.chord;
                // Add chord text as an annotation modifier at the beginning of stave
                const annotation = new VF.Annotation(chordSymbol)
                    .setFont('Outfit', 15, 'bold')
                    .setVerticalJustification(VF.Annotation.VerticalJustify.TOP);
                
                // We will attach annotation to first note in this measure, or draw text directly
                // Drawing text directly to context makes it extremely robust and visually centered!
                context.save();
                context.fillStyle = '#8b5cf6'; // Premium Accent Violet
                context.setFont('Outfit', 15, '800');
                // Draw chord text slightly offset above the stave center
                context.fillText(chordSymbol, currentX + (staveWidth / 2) - 15, currentY - 15);
                context.restore();
            }
            
            // 3. Group and Quantize notes in this measure
            const measureStartAbs = m * secondsPerMeasure;
            const measureNotes = notes.filter(n => 
                n.start >= measureStartAbs && n.start < (m + 1) * secondsPerMeasure
            );
            
            const staveNotes = this.quantizeMeasure(measureNotes, secondsPerMeasure, measureStartAbs);
            
            if (staveNotes.length > 0) {
                try {
                    // Create Voice
                    const voice = new VF.Voice({ num_beats: 4, beat_value: 4 });
                    voice.setStrict(false); // Relaxes VexFlow strict beat constraints to prevent crashes
                    voice.addTickables(staveNotes);
                    
                    // Format and render
                    new VF.Formatter().joinVoices([voice]).format([voice], staveWidth - 50);
                    voice.draw(context, stave);
                } catch (err) {
                    console.warn(`Measure ${m} Voice Render Exception:`, err);
                    // Safe Fallback: if voice fails to align beats, draw empty beats/rests to prevent application freezing
                    this.drawEmptyMeasureFallback(stave, context, VF);
                }
            } else {
                // Empty measure fallback (render a whole rest)
                this.drawEmptyMeasureFallback(stave, context, VF);
            }
            
            // Shift coordinates for next measure
            currentX += staveWidth;
        }
    }

    /**
     * Draw a safe whole rest inside stave in case of empty measure or VexFlow parsing error
     */
    drawEmptyMeasureFallback(stave, context, VF) {
        try {
            const fallbackRest = new VF.StaveNote({ keys: ['b/4'], duration: 'wr' });
            const voice = new VF.Voice({ num_beats: 4, beat_value: 4 });
            voice.setStrict(false);
            voice.addTickables([fallbackRest]);
            new VF.Formatter().joinVoices([voice]).format([voice], stave.getWidth() - 50);
            voice.draw(context, stave);
        } catch (e) {
            // Ultimate fallback
        }
    }
}

// window 전역 객체에 바인딩하여 file:// 프로토콜에서의 CORS 우회 지원
window.scoreRenderer = new SheetMusicRenderer();

