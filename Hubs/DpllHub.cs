using DPLL_Ultrasonic_DAQ.Models;
using DPLL_Ultrasonic_DAQ.Services;
using Microsoft.AspNetCore.SignalR;

namespace DPLL_Ultrasonic_DAQ.Hubs;

/// <summary>
/// SignalR hub exposing the live DPLL telemetry stream and control commands
/// to the web UI. All firmware traffic is funneled through
/// <see cref="SerialDeviceService"/> so a single connection owns the COM port.
/// </summary>
public class DpllHub : Hub
{
    private readonly SerialDeviceService _device;
    private readonly CsvLoggerService _logger;
    private readonly SweepStartGuard _sweepGuard;

    public DpllHub(SerialDeviceService device, CsvLoggerService logger, SweepStartGuard sweepGuard)
    {
        _device = device;
        _logger = logger;
        _sweepGuard = sweepGuard;
    }

    /// <summary>
    /// Begin CSV logging. Returns the absolute path of the created file, or
    /// null if a recording is already in progress.
    /// </summary>
    public string? StartLogging()
    {
        if (_device.State != DeviceConnectionState.Connected) return null;
        return _logger.Start() ? _logger.FilePath : null;
    }

    /// <summary>
    /// Stop CSV logging. Returns the absolute path of the closed file, or
    /// null if no recording was active.
    /// </summary>
    public string? StopLogging()
    {
        var path = _logger.Stop();
        return path;
    }

    /// <summary>Current logging state (active flag, file path, row count).</summary>
    public object GetLoggingStatus() => new
    {
        Active = _logger.IsLogging,
        File = _logger.FilePath,
        Rows = _logger.RowCount,
        StartedAt = _logger.StartedAt.ToString("O")
    };

    public override Task OnConnectedAsync()
    {
        // Push the current snapshot to the new client immediately.
        if (_device.Latest is { } t)
        {
            Clients.Caller.SendAsync("Telemetry", t);
        }
        if (_device.Configuration is { } c)
        {
            Clients.Caller.SendAsync("Configuration", c);
        }
        if (_device.LastSonicationStatus is { } s)
        {
            Clients.Caller.SendAsync("SonicationStatus", s);
        }
        if (_device.LatestAdcSnapshot is { } snap)
        {
            Clients.Caller.SendAsync("AdcSnapshot", snap);
        }
        Clients.Caller.SendAsync("ConnectionState", (int)_device.State, _device.PortName);
        return base.OnConnectedAsync();
    }

    // Explicit one-shot diagnostic capture; these do not alter PID configuration.
    public async Task<bool> ArmRawWindow() => await _device.ArmRawWindowAsync();
    public async Task<RawWindowInfo> GetRawWindowInfo() => await _device.GetRawWindowInfoAsync();
    public async Task<string> ExportRawWindowCsv(string condition) =>
        await _device.ExportRawWindowCsvAsync(condition);

    /// <summary>Enable/disable the 100 Hz firmware telemetry stream.</summary>
    public void SetStreamEnabled(bool enabled) => _device.EnableStream(enabled);

    /// <summary>Apply configuration changes (non-null fields only).</summary>
    public async Task<bool> ApplyConfiguration(DpllConfigurationPatch patch)
    {
        try { return await _device.ApplyConfigurationAsync(patch); }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException)
        { throw new HubException(ex.Message); }
    }

    /// <summary>Reset the control loop (clear integrator, restart from center).</summary>
    public void ResetLoop() => _device.ResetLoop();

    /// <summary>Shut down the control loop (DAC to 0 V).</summary>
    public void ShutdownLoop() => _device.ShutdownLoop();

    /// <summary>Set manual DAC voltage (disables the loop).</summary>
    public void SetManualVoltage(double volts) => _device.SetManualVoltage(volts);

    /// <summary>Set manual DDS frequency (disables the loop).</summary>
    public void SetManualFrequency(double freqHz) => _device.SetManualFrequency(freqHz);

    /// <summary>Re-enable automatic control (manual mode off).</summary>
    public void RunLoop() => _device.RunLoop();

    /// <summary>Ask the firmware to re-dump its configuration.</summary>
    public void RefreshConfiguration() => _device.RefreshConfiguration();

    /// <summary>Save current firmware configuration to 24LC16B EEPROM.</summary>
    public void SaveConfigurationToEeprom() => _device.SaveConfigurationToEeprom();

    /// <summary>Load saved configuration from 24LC16B EEPROM and apply it.</summary>
    public void LoadConfigurationFromEeprom() => _device.LoadConfigurationFromEeprom();

    /// <summary>Reset configuration in 24LC16B EEPROM and restore defaults.</summary>
    public void ResetEepromConfiguration() => _device.ResetEepromConfiguration();

    /// <summary>Start hardware timer pulse sonication sequence on PA5.</summary>
    public void StartSonication(uint onTimeMs, uint restTimeMs, uint cycles) =>
        _device.StartSonication(onTimeMs, restTimeMs, cycles);

    /// <summary>Stop / abort pulse sonication immediately.</summary>
    public void StopSonication() =>
        _device.StopSonication();

    /// <summary>Request latest pulse sonication status.</summary>
    public void RequestSonicationStatus() =>
        _device.RequestSonicationStatus();

    /// <summary>Start firmware-driven Phase Response (Bode Plot) sweep.</summary>
    public string PrepareSweep(bool fine) => _sweepGuard.Prepare(Context.ConnectionId, fine);
    public object GetSweepPolicy() => new { GuardVersion = 3, AutomaticRepeats = false, AdaptiveRangeExpansion = true };

    public void StartBodeSweep(double startFreqHz, double stopFreqHz, double stepFreqHz, uint pulseOnMs, uint restGapMs, string token)
    {
        _sweepGuard.Consume(Context.ConnectionId, token, startFreqHz, stopFreqHz, stepFreqHz, pulseOnMs, restGapMs);
        try { _device.StartBodeSweep((float)startFreqHz, (float)stopFreqHz, (float)stepFreqHz, pulseOnMs, restGapMs); }
        catch { _sweepGuard.Complete(); throw; }
    }

    public void StartAdaptiveSweep(double low, double high, double resolution, uint pulseMs, uint gapMs, string objective, int maxPoints, int stagePoints, string token)
    {
        if (objective is not ("current_peak" or "phase_zero")) throw new HubException("Invalid refinement objective.");
        if (stagePoints is not (7 or 9 or 11)) throw new HubException("Invalid stage sampling density.");
        _sweepGuard.Consume(Context.ConnectionId, token, low, high, resolution, pulseMs, gapMs, maxPoints);
        try { _device.StartAdaptiveSweep((float)low, (float)high, (float)resolution, pulseMs, gapMs,
            (byte)(objective == "phase_zero" ? 1 : 0), (ushort)maxPoints, (byte)stagePoints); }
        catch { _sweepGuard.Complete(); throw; }
    }

    /// <summary>Stop / abort firmware-driven Phase Response (Bode Plot) sweep.</summary>
    public void StopBodeSweep() =>
        _device.StopBodeSweep();

    /// <summary>Request an instantaneous raw ADC waveform snapshot.</summary>
    public void TriggerAdcSnapshot() =>
        _device.TriggerAdcSnapshot();
}
