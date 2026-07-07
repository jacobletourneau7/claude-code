/**
 * SleepEaseTech — Morning Report
 * Renders the finished session's stats: totals, per-hour chart, and an
 * episode list with wall-clock timestamps.
 */

class Report {
  constructor(container) {
    this.container = container;
  }

  render(session) {
    const summary = SessionLogger.summarize(session);
    this.container.innerHTML = '';

    // Stat tiles
    const stats = Utils.createElement('div', { className: 'report-stats' }, [
      this._stat('Session length', Utils.formatTimeShort(summary.durationMs / 1000)),
      this._stat('Snoring time', Utils.formatTimeShort(summary.totalSnoreMs / 1000)),
      this._stat('Episodes', String(summary.episodeCount)),
      this._stat(
        'Longest episode',
        summary.longest
          ? Utils.formatTimeShort((summary.longest.end - summary.longest.start) / 1000)
          : '—'
      )
    ]);
    this.container.appendChild(stats);

    // Per-hour chart
    if (summary.episodeCount > 0) {
      const chartWrap = Utils.createElement('div', { className: 'report-chart-wrap' });
      const title = Utils.createElement('div', { className: 'report-section-title' }, [
        'Snoring by hour'
      ]);
      const canvas = Utils.createElement('canvas', { className: 'report-chart' });
      chartWrap.appendChild(title);
      chartWrap.appendChild(canvas);
      this.container.appendChild(chartWrap);
      // Draw after layout so clientWidth is real
      requestAnimationFrame(() => this._drawHourChart(canvas, session));
    }

    // Episode list
    if (summary.episodes.length > 0) {
      const listTitle = Utils.createElement('div', { className: 'report-section-title' }, [
        'Episodes'
      ]);
      const list = Utils.createElement('div', { className: 'episode-list' });
      for (const ep of summary.episodes) {
        list.appendChild(
          Utils.createElement('div', { className: 'episode-row' }, [
            Utils.createElement('span', { className: 'episode-time' }, [
              Utils.formatWallTime(new Date(ep.start))
            ]),
            Utils.createElement('span', { className: 'episode-duration' }, [
              Utils.formatTimeShort((ep.end - ep.start) / 1000)
            ]),
            Utils.createElement('span', { className: 'episode-confidence' }, [
              `peak ${(ep.peakConfidence * 100).toFixed(0)}%`
            ])
          ])
        );
      }
      this.container.appendChild(listTitle);
      this.container.appendChild(list);
    } else {
      this.container.appendChild(
        Utils.createElement('div', { className: 'report-empty' }, [
          'No snoring detected this session. Sleep well!'
        ])
      );
    }
  }

  _stat(label, value) {
    return Utils.createElement('div', { className: 'stat-tile' }, [
      Utils.createElement('div', { className: 'stat-value' }, [value]),
      Utils.createElement('div', { className: 'stat-label' }, [label])
    ]);
  }

  _drawHourChart(canvas, session) {
    const buckets = SessionLogger.hourlyBreakdown(session);
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 300;
    const height = canvas.clientHeight || 120;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const max = Math.max(...buckets, 1);
    const pad = 18;
    const barW = (width - pad) / buckets.length;
    const startHour = new Date(session.start).getHours();

    buckets.forEach((seconds, i) => {
      const h = (seconds / max) * (height - pad - 8);
      const x = pad + i * barW;
      ctx.fillStyle = seconds > 0 ? '#8B5CF6' : 'rgba(255,255,255,0.08)';
      ctx.fillRect(x, height - pad - h, Math.max(barW - 3, 2), Math.max(h, 2));

      ctx.fillStyle = 'rgba(152,152,176,0.7)';
      ctx.font = '9px sans-serif';
      const hourLabel = `${(startHour + i) % 24}h`;
      ctx.fillText(hourLabel, x, height - 5);
    });
  }
}
