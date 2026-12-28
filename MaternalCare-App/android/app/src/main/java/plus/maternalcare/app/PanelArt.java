package plus.maternalcare.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BlurMaskFilter;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;

/**
 * The pictures on a notification panel that change with what they show: the
 * glass that fills, the week ring, and the light behind a call. The others
 * are drawables (panel_art_*).
 */
final class PanelArt {
    private PanelArt() { }

    private static Canvas canvas(Bitmap[] out, Context c, float wDp, float hDp, float units) {
        float d = Math.min(3f, c.getResources().getDisplayMetrics().density);
        out[0] = Bitmap.createBitmap(Math.round(wDp * d), Math.round(hDp * d), Bitmap.Config.ARGB_8888);
        Canvas k = new Canvas(out[0]);
        k.scale(wDp * d / units, wDp * d / units);
        return k;
    }

    private static Paint fill(int color) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(color);
        return p;
    }

    /** A glass of water, `glasses` of 8 full. Drawn on a square of 108. */
    static Bitmap glass(Context c, int glasses) {
        Bitmap[] out = new Bitmap[1];
        Canvas k = canvas(out, c, 84, 84, 108);
        k.translate(4, 1);
        k.drawOval(new RectF(24, 97, 76, 105), fill(0x331C5F9E));

        Path rim = new Path();
        rim.moveTo(20, 10); rim.lineTo(80, 10); rim.lineTo(73, 91);
        rim.quadTo(72, 102, 61, 102); rim.lineTo(39, 102); rim.quadTo(28, 102, 27, 91); rim.close();
        k.drawPath(rim, fill(0xFFEAF6FF));

        Path inside = new Path();
        inside.moveTo(24, 14); inside.lineTo(76, 14); inside.lineTo(70, 90);
        inside.quadTo(69, 98, 61, 98); inside.lineTo(39, 98); inside.quadTo(31, 98, 30, 90); inside.close();
        if (glasses > 0) {
            float top = Math.max(19, 94 - glasses * 9.6f);
            k.save();
            k.clipPath(inside);
            k.drawPath(wave(top - 3, 5), fill(0xFFA9E0FF));
            Paint water = fill(Color.WHITE);
            water.setShader(new LinearGradient(0, top, 0, 100, 0xFF6CCBFF, 0xFF1C7FD6, Shader.TileMode.CLAMP));
            k.drawPath(wave(top, -5), water);
            k.restore();
        }
        Paint edge = fill(0xFFB9DEFA);
        edge.setStyle(Paint.Style.STROKE);
        edge.setStrokeWidth(2);
        k.drawPath(rim, edge);
        Paint light = fill(0x99FFFFFF);
        light.setStyle(Paint.Style.STROKE);
        light.setStrokeWidth(5);
        light.setStrokeCap(Paint.Cap.ROUND);
        k.drawLine(31, 21, 35, 78, light);
        return out[0];
    }

    private static Path wave(float y, float swell) {
        Path p = new Path();
        p.moveTo(0, y);
        for (int x = 0; x < 100; x += 20) { p.quadTo(x + 10, y + swell, x + 20, y); swell = -swell; }
        p.lineTo(100, 110); p.lineTo(0, 110); p.close();
        return p;
    }

    /** The weeks gone, as a ring. The number is text over it, so it follows the theme. */
    static Bitmap week(Context c, int week) {
        Bitmap[] out = new Bitmap[1];
        Canvas k = canvas(out, c, 84, 84, 100);
        RectF ring = new RectF(11, 11, 89, 89);
        Paint p = fill(0x333F66F0);
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(11);
        k.drawArc(ring, 0, 360, false, p);
        p.setColor(0xFF3F66F0);            // the track was see-through; the ring is not
        p.setStrokeCap(Paint.Cap.ROUND);
        p.setShader(new LinearGradient(11, 89, 89, 11, 0xFF22B8C4, 0xFF3F66F0, Shader.TileMode.CLAMP));
        k.drawArc(ring, -90, 360f * Math.min(40, Math.max(1, week)) / 40, false, p);
        return out[0];
    }

    /** White, with slanted beams of blue and aqua over a faint grid, as behind the website's panels. */
    static Bitmap beams(Context c, float wDp, float hDp) {
        Bitmap[] out = new Bitmap[1];
        Canvas k = canvas(out, c, wDp, hDp, wDp);
        Path card = new Path();
        card.addRoundRect(new RectF(0, 0, wDp, hDp), 22, 22, Path.Direction.CW);
        k.drawPath(card, fill(Color.WHITE));
        k.save();
        k.clipPath(card);
        int[] colors = { 0xFFC9DCFF, 0xFFC4EEF6, 0xFFBCD2FF, 0xFFD3E4FF, 0xFFC4EEF6 };
        k.rotate(32, wDp / 2, hDp / 2);
        for (int i = 0; i < colors.length; i++) {
            Paint beam = fill(colors[i]);
            beam.setMaskFilter(new BlurMaskFilter(11, BlurMaskFilter.Blur.NORMAL));
            float x = wDp * (0.06f + i * 0.215f);
            k.drawRect(x, -wDp, x + 24 + (i % 2) * 10, wDp * 2, beam);
        }
        k.restore();
        k.save();
        k.clipPath(card);
        Paint line = fill(0x123F66F0);
        for (float x = 26; x < wDp; x += 26) k.drawRect(x, 0, x + 1, hDp, line);
        for (float y = 26; y < hDp; y += 26) k.drawRect(0, y, wDp, y + 1, line);
        k.restore();
        return out[0];
    }

    /** The caller's initials, with the rings of a ringing call around them. */
    static Bitmap caller(Context c, String name) {
        Bitmap[] out = new Bitmap[1];
        Canvas k = canvas(out, c, 56, 56, 100);
        Paint ring = fill(0x335B83FB);
        ring.setStyle(Paint.Style.STROKE);
        ring.setStrokeWidth(2.5f);
        k.drawCircle(50, 50, 48, ring);
        ring.setColor(0x885B83FB);
        k.drawCircle(50, 50, 43, ring);
        Paint face = fill(Color.WHITE);
        face.setShader(new LinearGradient(20, 15, 80, 90, 0xFF7A9DFF, 0xFF3352D4, Shader.TileMode.CLAMP));
        k.drawCircle(50, 50, 38, face);
        Paint t = fill(Color.WHITE);
        t.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        t.setTextAlign(Paint.Align.CENTER);
        t.setTextSize(28);
        k.drawText(initials(name), 50, 60, t);
        return out[0];
    }

    static String initials(String name) {
        StringBuilder s = new StringBuilder();
        for (String w : name.replaceFirst("(?i)^dr\\.?\\s+", "").trim().split("\\s+")) {
            if (!w.isEmpty() && s.length() < 2) s.append(Character.toUpperCase(w.charAt(0)));
        }
        return s.toString();
    }
}
