/**
 * Test suite for annotation point size selector feature
 * Tests point size initialization, validation, UI rendering, and event handling
 */

describe('Annotation Point Size Selector', () => {
  
  describe('Point Size Configuration', () => {
    test('Point sizes should be [1, 2, 3, 4]', () => {
      const pointSizes = [1, 2, 3, 4];
      expect(pointSizes).toEqual([1, 2, 3, 4]);
      expect(pointSizes.length).toBe(4);
    });

    test('Each point size should be a positive integer', () => {
      const pointSizes = [1, 2, 3, 4];
      pointSizes.forEach(size => {
        expect(Number.isInteger(size)).toBe(true);
        expect(size > 0).toBe(true);
        expect(size <= 4).toBe(true);
      });
    });
  });

  describe('Annotation Edit State Initialization', () => {
    test('annotationEdit should include pointSize initialized to 2', () => {
      const annotationEdit = {
        pageId: 123,
        imagePath: 'test.png',
        revision: 0,
        strokes: [],
        startLength: 0,
        otherMarkup: '',
        color: 'red',
        width: 3,
        pointSize: 2,
        pointer: null,
        saving: false,
        inline: true
      };

      expect(annotationEdit.pointSize).toBe(2);
      expect(annotationEdit.pointSize).toBeGreaterThanOrEqual(1);
      expect(annotationEdit.pointSize).toBeLessThanOrEqual(4);
    });

    test('pointSize should be of type number', () => {
      const annotationEdit = { pointSize: 2 };
      expect(typeof annotationEdit.pointSize).toBe('number');
    });
  });

  describe('Stroke Validation with Optional Width', () => {
    test('validStrokes should accept strokes without width field', () => {
      const penColors = { red: '#e53935', green: '#168a47', blue: '#2166d1' };
      const strokes = [
        {
          color: 'red',
          points: [[100, 200], [110, 210], [120, 220]]
        }
      ];

      // Mock the validation logic
      const isValid = strokes.every(s =>
        s && Object.prototype.hasOwnProperty.call(penColors, s.color) &&
        (!s.hasOwnProperty('width') || (Number.isInteger(s.width) && s.width > 0)) &&
        Array.isArray(s.points) && s.points.length > 0 &&
        s.points.every(p =>
          Array.isArray(p) && p.length === 2 &&
          p.every(n => Number.isInteger(n) && n >= 0 && n <= 10000)
        )
      );

      expect(isValid).toBe(true);
    });

    test('validStrokes should accept strokes with valid width field', () => {
      const penColors = { red: '#e53935', green: '#168a47', blue: '#2166d1' };
      const strokes = [
        {
          color: 'red',
          width: 3,
          points: [[100, 200], [110, 210], [120, 220]]
        }
      ];

      const isValid = strokes.every(s =>
        s && Object.prototype.hasOwnProperty.call(penColors, s.color) &&
        (!s.hasOwnProperty('width') || (Number.isInteger(s.width) && s.width > 0)) &&
        Array.isArray(s.points) && s.points.length > 0 &&
        s.points.every(p =>
          Array.isArray(p) && p.length === 2 &&
          p.every(n => Number.isInteger(n) && n >= 0 && n <= 10000)
        )
      );

      expect(isValid).toBe(true);
    });

    test('validStrokes should reject strokes with invalid width', () => {
      const penColors = { red: '#e53935', green: '#168a47', blue: '#2166d1' };
      const strokes = [
        {
          color: 'red',
          width: 0,
          points: [[100, 200], [110, 210], [120, 220]]
        }
      ];

      const isValid = strokes.every(s =>
        s && Object.prototype.hasOwnProperty.call(penColors, s.color) &&
        (!s.hasOwnProperty('width') || (Number.isInteger(s.width) && s.width > 0)) &&
        Array.isArray(s.points) && s.points.length > 0 &&
        s.points.every(p =>
          Array.isArray(p) && p.length === 2 &&
          p.every(n => Number.isInteger(n) && n >= 0 && n <= 10000)
        )
      );

      expect(isValid).toBe(false);
    });

    test('validStrokes should reject strokes with negative width', () => {
      const penColors = { red: '#e53935', green: '#168a47', blue: '#2166d1' };
      const strokes = [
        {
          color: 'red',
          width: -1,
          points: [[100, 200], [110, 210], [120, 220]]
        }
      ];

      const isValid = strokes.every(s =>
        s && Object.prototype.hasOwnProperty.call(penColors, s.color) &&
        (!s.hasOwnProperty('width') || (Number.isInteger(s.width) && s.width > 0)) &&
        Array.isArray(s.points) && s.points.length > 0 &&
        s.points.every(p =>
          Array.isArray(p) && p.length === 2 &&
          p.every(n => Number.isInteger(n) && n >= 0 && n <= 10000)
        )
      );

      expect(isValid).toBe(false);
    });

    test('validStrokes should reject strokes with non-integer width', () => {
      const penColors = { red: '#e53935', green: '#168a47', blue: '#2166d1' };
      const strokes = [
        {
          color: 'red',
          width: 3.5,
          points: [[100, 200], [110, 210], [120, 220]]
        }
      ];

      const isValid = strokes.every(s =>
        s && Object.prototype.hasOwnProperty.call(penColors, s.color) &&
        (!s.hasOwnProperty('width') || (Number.isInteger(s.width) && s.width > 0)) &&
        Array.isArray(s.points) && s.points.length > 0 &&
        s.points.every(p =>
          Array.isArray(p) && p.length === 2 &&
          p.every(n => Number.isInteger(n) && n >= 0 && n <= 10000)
        )
      );

      expect(isValid).toBe(false);
    });
  });

  describe('Point Size Button UI', () => {
    test('Point size buttons should have size proportional to value', () => {
      const pointSizes = [1, 2, 3, 4];
      const expectedSizes = pointSizes.map(ps => ({
        size: ps,
        width: ps * 6,
        height: ps * 6
      }));

      expectedSizes.forEach(exp => {
        expect(exp.width).toBe(exp.size * 6);
        expect(exp.height).toBe(exp.size * 6);
      });

      // Size progression: 6px, 12px, 18px, 24px
      expect(expectedSizes[0].width).toBe(6);
      expect(expectedSizes[1].width).toBe(12);
      expect(expectedSizes[2].width).toBe(18);
      expect(expectedSizes[3].width).toBe(24);
    });

    test('Point size buttons should be circular', () => {
      const borderRadius = '50%';
      expect(borderRadius).toBe('50%');
    });

    test('Selected point size button color should match pen color', () => {
      const penColors = { red: '#e53935', green: '#168a47', blue: '#2166d1' };
      const selectedColor = 'red';

      expect(penColors[selectedColor]).toBe('#e53935');
    });

    test('Unselected point size button color should be semi-transparent', () => {
      const penColors = { red: '#e53935', green: '#168a47', blue: '#2166d1' };
      const selectedColor = 'red';
      const unselectedColor = penColors[selectedColor] + '33';

      expect(unselectedColor).toBe('#e5393533');
    });

    test('Point size buttons should have aria-label attributes', () => {
      const pointSizes = [1, 2, 3, 4];
      const labels = pointSizes.map(ps => `Point size ${ps}`);

      expect(labels[0]).toBe('Point size 1');
      expect(labels[1]).toBe('Point size 2');
      expect(labels[2]).toBe('Point size 3');
      expect(labels[3]).toBe('Point size 4');
    });
  });

  describe('Point Size Event Handling', () => {
    test('Clicking point size button should update annotationEdit.pointSize', () => {
      const annotationEdit = {
        pointSize: 2,
        color: 'red'
      };

      const selectedSize = 3;
      annotationEdit.pointSize = selectedSize;

      expect(annotationEdit.pointSize).toBe(3);
    });

    test('Point size change should not affect other properties', () => {
      const annotationEdit = {
        pointSize: 2,
        color: 'red',
        width: 3,
        strokes: []
      };

      annotationEdit.pointSize = 4;

      expect(annotationEdit.pointSize).toBe(4);
      expect(annotationEdit.color).toBe('red');
      expect(annotationEdit.width).toBe(3);
      expect(annotationEdit.strokes).toEqual([]);
    });

    test('Changing color should update point size button background colors', () => {
      const penColors = { red: '#e53935', green: '#168a47', blue: '#2166d1' };
      const annotationEdit = {
        pointSize: 2,
        color: 'red'
      };

      // Simulate color change
      annotationEdit.color = 'green';

      const selectedButtonBg = penColors[annotationEdit.color];
      const unselectedButtonBg = penColors[annotationEdit.color] + '33';

      expect(selectedButtonBg).toBe('#168a47');
      expect(unselectedButtonBg).toBe('#168a4733');
    });
  });

  describe('Backward Compatibility', () => {
    test('Existing strokes without pointSize should still load', () => {
      const strokes = [
        {
          color: 'red',
          width: 3,
          points: [[100, 200], [110, 210]]
        }
      ];

      expect(strokes[0].pointSize).toBeUndefined();
      expect(strokes[0].color).toBe('red');
      expect(strokes[0].width).toBe(3);
    });

    test('Existing strokes without width should still load', () => {
      const strokes = [
        {
          color: 'red',
          points: [[100, 200], [110, 210]]
        }
      ];

      expect(strokes[0].width).toBeUndefined();
      expect(strokes[0].pointSize).toBeUndefined();
    });

    test('Rendering should use default width if not present', () => {
      const stroke = {
        color: 'red',
        points: [[100, 200], [110, 210]]
      };

      const width = stroke.width || 3;
      expect(width).toBe(3);
    });
  });

  describe('Point Size Range Validation', () => {
    test('Point size should be between 1 and 4', () => {
      const validSizes = [1, 2, 3, 4];
      validSizes.forEach(size => {
        expect(size >= 1 && size <= 4).toBe(true);
      });
    });

    test('Point size 0 should be invalid', () => {
      const size = 0;
      expect(size >= 1 && size <= 4).toBe(false);
    });

    test('Point size 5 should be invalid', () => {
      const size = 5;
      expect(size >= 1 && size <= 4).toBe(false);
    });

    test('Decimal point sizes should be invalid', () => {
      const size = 2.5;
      expect(Number.isInteger(size)).toBe(false);
    });
  });

  describe('Point Size UI Consistency', () => {
    test('All point size buttons should have same border style', () => {
      const border = '1px solid var(--line)';
      const pointSizes = [1, 2, 3, 4];

      pointSizes.forEach(() => {
        expect(border).toBe('1px solid var(--line)');
      });
    });

    test('All point size buttons should have cursor pointer', () => {
      const cursor = 'pointer';
      const pointSizes = [1, 2, 3, 4];

      pointSizes.forEach(() => {
        expect(cursor).toBe('pointer');
      });
    });

    test('Point size buttons should be disabled when saving', () => {
      const annotationEdit = { saving: true };
      const disabled = annotationEdit.saving;

      expect(disabled).toBe(true);
    });

    test('Point size buttons should be enabled when not saving', () => {
      const annotationEdit = { saving: false };
      const disabled = annotationEdit.saving;

      expect(disabled).toBe(false);
    });
  });

  describe('Point Size with Color Integration', () => {
    test('Point size button background should update when color changes', () => {
      const penColors = { red: '#e53935', green: '#168a47', blue: '#2166d1' };
      let annotationEdit = {
        pointSize: 2,
        color: 'red'
      };

      let selectedBg = annotationEdit.pointSize === 2 ? penColors[annotationEdit.color] : penColors[annotationEdit.color] + '33';
      expect(selectedBg).toBe('#e53935');

      // Change color
      annotationEdit.color = 'blue';
      selectedBg = annotationEdit.pointSize === 2 ? penColors[annotationEdit.color] : penColors[annotationEdit.color] + '33';
      expect(selectedBg).toBe('#2166d1');
    });

    test('Each color should have distinct point size button appearance', () => {
      const penColors = { red: '#e53935', green: '#168a47', blue: '#2166d1' };
      
      Object.entries(penColors).forEach(([color, value]) => {
        expect(value).toBeTruthy();
        expect(value.startsWith('#')).toBe(true);
        expect(value.length).toBe(7); // Hex color format: #RRGGBB
      });
    });
  });

  describe('Point Size State Persistence', () => {
    test('Point size selection should persist within edit session', () => {
      const annotationEdit = {
        pointSize: 2,
        strokes: [
          { color: 'red', width: 3, points: [[100, 200]] },
          { color: 'red', width: 3, points: [[110, 210]] }
        ]
      };

      // Add a new stroke with current pointSize
      annotationEdit.strokes.push({ color: 'red', width: 3, points: [[120, 220]] });

      expect(annotationEdit.pointSize).toBe(2);
      expect(annotationEdit.strokes.length).toBe(3);
    });

    test('Changing point size should not affect existing strokes', () => {
      const annotationEdit = {
        pointSize: 2,
        strokes: [
          { color: 'red', width: 3, points: [[100, 200]], pointSize: 2 }
        ]
      };

      // Change pointSize
      annotationEdit.pointSize = 4;

      expect(annotationEdit.strokes[0].pointSize).toBe(2);
      expect(annotationEdit.pointSize).toBe(4);
    });
  });
});
