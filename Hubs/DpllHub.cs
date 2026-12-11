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

    public override async Task OnConnectedAsync()
    {
        // Push the current snapshot to the new client immediately.
        if (_device.Latest is { } t)
        {
            await Clients.Caller.SendAsync("Telemetry", t);
        }
        if (_device.Configuration is { } c)
        {
            await Clients.Caller.SendAsync("Configuration", c);
        }
        if (_device.LastSonicationStatus is { } s)
        {
            await Clients.Caller.SendAsync("SonicationStatus", s);
        }
        if (_device.LatestAdcSnapshot is { } snap)
        {
            await Clients.Caller.SendAsync("AdcSnapshot", snap);
        }
        await _device.SendConnectionState((state, detail) => Clients.Caller.SendAsync("ConnectionState", (int)state, detail));
        await base.OnConnectedAsync();
    }

    // Explicit one-shot diagnostic capture; these do not alter PID configuration.
    public async Task<bool> ArmRawWindow() => await _device.ArmRawWindowAsync();
    public async Task<RawWindowInfo> GetRawWindowInfo() => await _device.GetRawWindowInfoAsync();
    public async Task<string> ExportRawWindowCsv(string condition) =>
        await _device.ExportRawWindowCsvAsync(condition);

    /// <summary>Enable/disable the 100 Hz firmware telemetry stream.</summary>
    public Task SetStreamEnabled(bool enabled) => _device.EnableStreamAsync(enabled);

    /// <summary>Apply configuration changes (non-null fields only).</summary>
    public async Task<bool> ApplyConfiguration(DpllConfigurationPatch patch)
    {
        try { return await _device.ApplyConfigurationAsync(patch); }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or IOException)
        { throw new HubException(ex.Message); }
    }

    /// <summary>Reset the control loop (clear integrator, restart from center).</summary>
    public void ResetLoop() => SendCommand(_device.ResetLoop);

    /// <summary>Shut down the control loop (DAC to 0 V).</summary>
    public void ShutdownLoop() => SendCommand(_device.ShutdownLoop);

    /// <summary>Set manual DAC voltage (disables the loop).</summary>
    public void SetManualVoltage(double volts) => SendCommand(() => _device.SetManualVoltage(volts));

    /// <summary>Set manual DDS frequency (disables the loop).</summary>
    public void SetManualFrequency(double freqHz) => SendCommand(() => _device.SetManualFrequency(freqHz));

    /// <summary>Re-enable automatic control (manual mode off).</summary>
    public void RunLoop() => SendCommand(_device.RunLoop);

    /// <summary>Ask the firmware to re-dump its configuration.</summary>
    public void RefreshConfiguration() => _device.RefreshConfiguration();

    /// <summary>Save current firmware configuration to 24LC16B EEPROM.</summary>
    public void SaveConfigurationToEeprom() => SendCommand(_device.SaveConfigurationToEeprom);

    /// <summary>Load saved configuration from 24LC16B EEPROM and apply it.</summary>
    public void LoadConfigurationFromEeprom() => SendCommand(_device.LoadConfigurationFromEeprom);

    /// <summary>Reset configuration in 24LC16B EEPROM and restore defaults.</summary>
    public void ResetEepromConfiguration() => SendCommand(_device.ResetEepromConfiguration);

    /// <summary>Start hardware timer pulse sonication sequence on PA5.</summary>
    public void StartSonication(uint onTimeMs, uint restTimeMs, uint cycles) =>
        SendCommand(() => _device.StartSonication(onTimeMs, restTimeMs, cycles));

    /// <summary>Stop / abort pulse sonication immediately.</summary>
    public void StopSonication() => SendCommand(_device.StopSonication);

    /// <summary>Request latest pulse sonication status.</summary>
    public void RequestSonicationStatus() => SendCommand(_device.RequestSonicationStatus);

    /// <summary>Start firmware-driven Phase Response (Bode Plot) sweep.</summary>
    public async Task<string> PrepareSweep(bool fine)
    {
        try
        {
            var confirmation = _device.WithOpenConnection(() => _sweepGuard.ConfirmAfterReconnect(_device.StopBodeSweep));
            if (!await confirmation.WaitAsync(SweepStartGuard.RecoveryTimeout, Context.ConnectionAborted))
                throw new HubException("The DPLL serial connection changed during sweep recovery. Retry after reconnecting.");

            return _device.WithOpenConnection(() => _sweepGuard.Prepare(Context.ConnectionId, fine));
        }
        catch (TimeoutException)
        {
            throw new HubException("Firmware did not confirm that the previous sweep stopped. Retry recovery before starting a new sweep.");
        }
        catch (Exception ex) when (ex is InvalidOperationException or IOException)
        {
            throw new HubException(ex.Message);
        }
    }
    public object GetSweepPolicy() => new { GuardVersion = 3, AutomaticRepeats = false, AdaptiveRangeExpansion = true };

    public void StartBodeSweep(double startFreqHz, double stopFreqHz, double stepFreqHz, uint pulseOnMs, uint restGapMs, string token)
    {
        StartSweep(token, startFreqHz, stopFreqHz, stepFreqHz, pulseOnMs, restGapMs, null,
            () => _device.StartBodeSweep((float)startFreqHz, (float)stopFreqHz, (float)stepFreqHz, pulseOnMs, restGapMs));
    }

    public void StartAdaptiveSweep(double low, double high, double resolution, uint pulseMs, uint gapMs, string objective, int maxPoints, int stagePoints, string token)
    {
        if (objective is not ("current_peak" or "phase_zero")) throw new HubException("Invalid refinement objective.");
        if (stagePoints is not (7 or 9 or 11)) throw new HubException("Invalid stage sampling density.");
        StartSweep(token, low, high, resolution, pulseMs, gapMs, maxPoints,
            () => _device.StartAdaptiveSweep((float)low, (float)high, (float)resolution, pulseMs, gapMs,
                (byte)(objective == "phase_zero" ? 1 : 0), (ushort)maxPoints, (byte)stagePoints));
    }

    private void StartSweep(string token, double low, double high, double step, uint pulseMs, uint gapMs,
        int? adaptivePoints, Action send)
    {
        try
        {
            _device.WithOpenConnection(() =>
            {
                _sweepGuard.Consume(Context.ConnectionId, token, low, high, step, pulseMs, gapMs, adaptivePoints);
                try { send(); }
                catch (IOException)
                {
                    // A failed write may have reached the device. Confirm its state before retrying.
                    _sweepGuard.ConnectionLost();
                    throw;
                }
                catch
                {
                    _sweepGuard.Complete();
                    throw;
                }
                return true;
            });
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or IOException)
        {
            throw new HubException(ex.Message);
        }
    }

    /// <summary>Stop / abort firmware-driven Phase Response (Bode Plot) sweep.</summary>
    public void StopBodeSweep() => SendCommand(_device.StopBodeSweep);

    /// <summary>Request an instantaneous raw ADC waveform snapshot.</summary>
    public void TriggerAdcSnapshot() => SendCommand(_device.TriggerAdcSnapshot);

    private static void SendCommand(Action send)
    {
        try { send(); }
        catch (Exception ex) when (ex is InvalidOperationException or IOException)
        {
            throw new HubException(ex.Message);
        }
    }
}
