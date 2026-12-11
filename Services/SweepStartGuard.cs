using System.Diagnostics;

namespace DPLL_Ultrasonic_DAQ.Services;

// One authorization per start; a completed sweep never authorizes another.
public sealed class SweepStartGuard
{
    private readonly object _sync = new();
    private string? _connection, _token;
    private DateTime _expires;
    private bool _fine, _active, _recoveryRequired;
    private TaskCompletionSource<bool>? _recovery;
    private long _recoveryStartedAt;
    internal static readonly TimeSpan RecoveryTimeout = TimeSpan.FromSeconds(2);

    public string Prepare(string connection, bool fine)
    {
        lock (_sync)
        {
            if (_active) throw new InvalidOperationException("A sweep is already active.");
            _connection = connection; _fine = fine;
            _expires = DateTime.UtcNow.AddSeconds(15);
            return _token = Guid.NewGuid().ToString("N");
        }
    }

    public void Consume(string connection, string? token, double start, double stop,
                        double step, uint pulseMs, uint gapMs, int? adaptivePoints = null)
    {
        lock (_sync)
        {
            if (_active || token is null || token != _token || connection != _connection || DateTime.UtcNow > _expires)
                throw new InvalidOperationException("Sweep start rejected. Reload DAQ and start with a new click.");
            _token = null;
            if (!double.IsFinite(start) || !double.IsFinite(stop) || !double.IsFinite(step) ||
                start < 1000 || stop > 100000 || stop < start || step < 0.5 ||
                pulseMs < 15 || pulseMs > 10000 || gapMs < 10 || gapMs > 30000)
                throw new ArgumentException("Invalid sweep parameters.");
            if (adaptivePoints.HasValue && (!_fine || adaptivePoints < 3 || adaptivePoints > 65535))
                throw new ArgumentException("Invalid adaptive point budget.");
            var points = adaptivePoints ?? Math.Floor((stop - start) / step + 1.0001);
            if ((!adaptivePoints.HasValue && points > 5000) || points > 65535)
                throw new ArgumentException("Adaptive measurement count exceeds the firmware packet capacity.");
            _active = true;
        }
    }

    public void Complete()
    {
        lock (_sync)
        {
            _active = false;
            _recoveryRequired = false;
            _recovery?.TrySetResult(true);
            _recovery = null;
        }
    }

    internal bool ShouldBroadcastPoint(bool terminal)
    {
        lock (_sync)
        {
            var recovering = _recoveryRequired;
            if (terminal) Complete();
            return !recovering;
        }
    }

    internal void ConnectionLost()
    {
        lock (_sync)
        {
            _token = null;
            _recoveryRequired = _active;
            _recovery?.TrySetResult(false);
            _recovery = null;
        }
    }

    // Caller holds the serial connection lock, so terminal frames and disconnects
    // cannot interleave with sending the recovery command.
    internal Task<bool> ConfirmAfterReconnect(Action stopSweep)
    {
        lock (_sync)
        {
            if (!_recoveryRequired) return Task.FromResult(true);
            if (_recovery is not null && Stopwatch.GetElapsedTime(_recoveryStartedAt) < RecoveryTimeout)
                return _recovery.Task;

            stopSweep();
            _recoveryStartedAt = Stopwatch.GetTimestamp();
            _recovery = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            return _recovery.Task;
        }
    }
}
