using System.Buffers.Binary;
using DPLL_Ultrasonic_DAQ.Models;

namespace DPLL_Ultrasonic_DAQ.Protocol;

/// <summary>Opcode values — must match the firmware's <c>Opcode.h</c> enum.</summary>
public static class Opcode
{
    public const ushort ILEGAL_OPCODE = 0x0000;
    public const ushort GET_VERSION = 0x0001;
    public const ushort SET_KP = 0x0002;
    public const ushort GET_KP = 0x0003;
    public const ushort SET_KI = 0x0004;
    public const ushort GET_KI = 0x0005;
    public const ushort SET_KD = 0x0006;
    public const ushort GET_KD = 0x0007;
    public const ushort SET_CENTER_VOLTAGE = 0x0008;
    public const ushort GET_CENTER_VOLTAGE = 0x0009;
    public const ushort SET_TARGET_PHASE = 0x000A;
    public const ushort GET_TARGET_PHASE = 0x000B;
    public const ushort SET_OUTPUT_LIMITS = 0x000C;
    public const ushort GET_OUTPUT_LIMITS = 0x000D;
    public const ushort SET_MAX_SLEW = 0x000E;
    public const ushort GET_MAX_SLEW = 0x000F;
    public const ushort SET_ENABLE_LOOP = 0x0010;
    public const ushort GET_LOOP_ENABLE = 0x0011;
    public const ushort RESET_LOOP = 0x0012;
    public const ushort SHUTDOWN_LOOP = 0x0013;
    public const ushort SET_VOLTAGE = 0x0014;
    public const ushort GET_VOLTAGE = 0x0015;
    public const ushort SET_ALLOW_SEND_STREAM = 0x0017;
    public const ushort GET_ALLOW_SEND_STREAM = 0x0018;
    public const ushort STREAM_DPLL_STATUS = 0x0019;
    public const ushort SET_LOOP_PERIOD = 0x001A;
    public const ushort GET_LOOP_PERIOD = 0x001B;
    public const ushort SET_LOCK_THRESHOLD = 0x001C;
    public const ushort GET_LOCK_THRESHOLD = 0x001D;
    public const ushort SET_MANUAL_MODE = 0x001E;
    public const ushort GET_MANUAL_MODE = 0x001F;
    public const ushort SET_LOCK_HOLD_CYCLES = 0x0020;
    public const ushort GET_LOCK_HOLD_CYCLES = 0x0021;
    public const ushort SET_LOCK_MEMORY_TIMEOUT = 0x0022;
    public const ushort GET_LOCK_MEMORY_TIMEOUT = 0x0023;
    public const ushort SET_SIGNAL_LOSS_BEHAVIOR = 0x0024;
    public const ushort GET_SIGNAL_LOSS_BEHAVIOR = 0x0025;
    public const ushort SET_STREAM_PERIOD = 0x0026;
    public const ushort GET_STREAM_PERIOD = 0x0027;
    public const ushort GET_EEPROM_STATUS = 0x0028;
    public const ushort SAVE_CONFIG_EEPROM = 0x0029;
    public const ushort LOAD_CONFIG_EEPROM = 0x002A;
    public const ushort SET_GENERATOR_SOURCE = 0x002B;
    public const ushort GET_GENERATOR_SOURCE = 0x002C;
    public const ushort SET_DDS_FREQ_BOUNDS = 0x002D;
    public const ushort GET_DDS_FREQ_BOUNDS = 0x002E;
    public const ushort SET_DDS_CENTER_FREQ = 0x002F;
    public const ushort GET_DDS_CENTER_FREQ = 0x0030;
    public const ushort SET_DDS_MANUAL_FREQ = 0x0031;
    public const ushort GET_DDS_MANUAL_FREQ = 0x0032;
    public const ushort SET_DDS_MCO_CLOCK   = 0x0033;
    public const ushort GET_DDS_MCO_CLOCK   = 0x0034;
    public const ushort RESET_CONFIG_EEPROM = 0x0035;
    public const ushort SET_CAPTURE_EDGE = 0x0036;
    public const ushort GET_CAPTURE_EDGE = 0x0037;
    public const ushort SET_TRACKING_DIR = 0x0038;
    public const ushort GET_TRACKING_DIR = 0x0039;
    public const ushort ARM_RAW_WINDOW = 0x003A;
    public const ushort GET_RAW_WINDOW_META = 0x003B;
    public const ushort GET_RAW_WINDOW_PAGE = 0x003C;
    public const ushort START_SONICATION = 0x0040;
    public const ushort STOP_SONICATION = 0x0041;
    public const ushort GET_SONICATION_STATUS = 0x0042;
    public const ushort START_BODE_SWEEP = 0x0043;
    public const ushort STOP_BODE_SWEEP = 0x0044;
    public const ushort BODE_SWEEP_POINT = 0x0045;
    public const ushort SET_PHASE_SOURCE = 0x0046;
    public const ushort GET_PHASE_SOURCE = 0x0047;
    public const ushort TRIGGER_ADC_SNAPSHOT = 0x0048;
    public const ushort ADC_SNAPSHOT_DATA = 0x0049;
    public const ushort SET_GOERTZEL_BURDEN = 0x004A;
    public const ushort GET_GOERTZEL_BURDEN = 0x004B;
}

/// <summary>
/// Builds and parses the firmware binary packet protocol.
///
/// Header (8 bytes):
///   [0]    start byte   0xAA
///   [1..2] opcode       uint16 LE
///   [3..4] address      uint16 LE
///   [5..6] length       uint16 LE = payloadLength + 1 (checksum byte)
///   [7]    end byte     0xBB
/// Payload: variable length + 1 trailing checksum byte.
/// Checksum = two's complement of the 8-bit sum of the payload bytes.
/// </summary>
public static class DpllProtocol
{
    public const int HeaderSize = 8;
    public const int MaxPayloadSize = 512;
    public const byte StartByte = 0xAA;
    public const byte EndByte = 0xBB;

    /// <summary>Max bytes read per serial poll (header + payload + checksum).</summary>
    public const int MaxPacketSize = HeaderSize + MaxPayloadSize + 1;

    /// <summary>
    /// Build a complete binary packet (header + payload + checksum).
    /// </summary>
    public static byte[] BuildPacket(ushort opcode, ushort address = 0, ReadOnlySpan<byte> payload = default)
    {
        int payloadLen = payload.Length;
        if (payloadLen > MaxPayloadSize)
        {
            throw new ArgumentOutOfRangeException(nameof(payload), $"Payload exceeds {MaxPayloadSize} bytes.");
        }

        byte[] buffer = new byte[HeaderSize + payloadLen + 1];

        buffer[0] = StartByte;
        BinaryPrimitives.WriteUInt16LittleEndian(buffer.AsSpan(1, 2), opcode);
        BinaryPrimitives.WriteUInt16LittleEndian(buffer.AsSpan(3, 2), address);
        BinaryPrimitives.WriteUInt16LittleEndian(buffer.AsSpan(5, 2), (ushort)(payloadLen + 1));
        buffer[7] = EndByte;

        if (payloadLen > 0)
        {
            payload.CopyTo(buffer.AsSpan(HeaderSize, payloadLen));
        }

        // Checksum over payload bytes only (matches firmware calculate_sum).
        buffer[^1] = ComputeChecksum(payload);
        return buffer;
    }

    /// <summary>
    /// Two's-complement checksum of the given bytes, matching the firmware.
    /// </summary>
    public static byte ComputeChecksum(ReadOnlySpan<byte> data)
    {
        uint sum = 0;
        foreach (byte b in data)
        {
            sum += b;
        }
        return (byte)((sum ^ 0xFF) + 1);
    }

    /// <summary>
    /// Try to parse a complete packet from <paramref name="buffer"/> (one or more
    /// packets may be buffered). Returns the number of bytes consumed, or -1 if
    /// more data is needed. Invalid framing is resynchronized by discarding bytes.
    /// </summary>
    public static bool TryParsePacket(ReadOnlySpan<byte> buffer, out int consumed, out ushort opcode, out ushort address, out ReadOnlySpan<byte> payload)
    {
        consumed = 0;
        opcode = 0;
        address = 0;
        payload = default;

        // Resync: scan for the start byte.
        int start = buffer.IndexOf((byte)StartByte);
        if (start < 0)
        {
            consumed = buffer.Length; // nothing useful — drop all
            return false;
        }
        if (start > 0)
        {
            consumed = start; // drop leading garbage
            return false;
        }

        // Need full header before inspecting.
        if (buffer.Length < HeaderSize)
        {
            return false;
        }
        if (buffer[7] != EndByte)
        {
            consumed = 1; // bad header — drop the start byte and resync
            return false;
        }

        ushort declaredLength = BinaryPrimitives.ReadUInt16LittleEndian(buffer.Slice(5, 2));
        if (declaredLength == 0 || declaredLength > MaxPayloadSize + 1)
        {
            consumed = 1;
            return false;
        }

        int total = HeaderSize + declaredLength;
        if (buffer.Length < total)
        {
            return false; // wait for the rest
        }

        payload = buffer.Slice(HeaderSize, declaredLength - 1);
        byte checksum = buffer[HeaderSize + declaredLength - 1];
        if (ComputeChecksum(payload) != checksum)
        {
            consumed = 1; // corrupt — drop the start byte and resync
            return false;
        }

        opcode = BinaryPrimitives.ReadUInt16LittleEndian(buffer.Slice(1, 2));
        address = BinaryPrimitives.ReadUInt16LittleEndian(buffer.Slice(3, 2));
        consumed = total;
        return true;
    }

    /// <summary>
    /// Decode the 16 or 20-byte <c>dpllStatusData</c> payload of an OPCODE_STREAM_DPLL_STATUS packet.
    /// Layout (packed, little-endian floats): freq Hz, phase ns, DAC V, (optional CurrentMagnitude mA), lock byte, stale byte, pad[2].
    /// </summary>
    public static DpllTelemetry DecodeStatusPayload(ReadOnlySpan<byte> payload, DateTimeOffset timestamp)
    {
        bool hasCurrentMag = payload.Length >= 20;
        int statusOffset = hasCurrentMag ? 16 : 12;

        var t = new DpllTelemetry
        {
            ReferenceFrequencyHz = ReadFloatLe(payload, 0),
            PhaseErrorNs = ReadFloatLe(payload, 4),
            DACVoltage_V = ReadFloatLe(payload, 8),
            CurrentMagnitude_mA = hasCurrentMag ? ReadFloatLe(payload, 12) : 0.0,
            LockStatus = payload.Length > statusOffset ? payload[statusOffset] : 0,
            PhaseStale = payload.Length > statusOffset + 1 ? payload[statusOffset + 1] : 0,
            EepromStatus = payload.Length > statusOffset + 2 ? payload[statusOffset + 2] : 0,
            DdsStatus = payload.Length > statusOffset + 3 ? payload[statusOffset + 3] : 0,
            Timestamp = timestamp.ToUnixTimeSeconds() + timestamp.Millisecond / 1000.0
        };
        return t;
    }

    private static float ReadFloatLe(ReadOnlySpan<byte> data, int offset)
    {
        if (data.Length < offset + 4)
        {
            return 0f;
        }
        return BitConverter.Int32BitsToSingle(BinaryPrimitives.ReadInt32LittleEndian(data.Slice(offset, 4)));
    }

    // ------------------------------------------------------------------
    // Payload encoders (little-endian, matching the firmware)
    // ------------------------------------------------------------------

    /// <summary>Encode a float as 4 little-endian bytes (firmware SET payloads).</summary>
    public static byte[] EncodeFloat(float value)
    {
        byte[] bytes = new byte[4];
        BinaryPrimitives.WriteInt32LittleEndian(bytes, BitConverter.SingleToInt32Bits(value));
        return bytes;
    }

    /// <summary>Encode a uint32 as 4 little-endian bytes (firmware SET payloads).</summary>
    public static byte[] EncodeUInt32(uint value)
    {
        byte[] bytes = new byte[4];
        BinaryPrimitives.WriteUInt32LittleEndian(bytes, value);
        return bytes;
    }

    /// <summary>Encode a bool as a single 0/1 byte (firmware SET payloads).</summary>
    public static byte[] EncodeBool(bool value) => [value ? (byte)1 : (byte)0];

    /// <summary>Encode a small uint8 value as a single byte (e.g. signal-loss behavior).</summary>
    public static byte[] EncodeUInt8(byte value) => [value];

    /// <summary>Encode 3 parameters for starting hardware timer pulse sonication.</summary>
    public static byte[] EncodeStartSonication(uint onTimeMs, uint restTimeMs, uint cycles)
    {
        byte[] bytes = new byte[12];
        BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(0, 4), onTimeMs);
        BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(4, 4), restTimeMs);
        BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(8, 4), cycles);
        return bytes;
    }

    /// <summary>Decode the 17-byte sonication status packet.</summary>
    public static SonicationStatus DecodeSonicationStatus(ReadOnlySpan<byte> payload)
    {
        if (payload.Length < 17)
        {
            return new SonicationStatus { State = 0 };
        }

        return new SonicationStatus
        {
            State = payload[0],
            CurrentCycle = BinaryPrimitives.ReadUInt32LittleEndian(payload.Slice(1, 4)),
            TargetCycles = BinaryPrimitives.ReadUInt32LittleEndian(payload.Slice(5, 4)),
            RemainingMs = BinaryPrimitives.ReadUInt32LittleEndian(payload.Slice(9, 4)),
            ElapsedMs = BinaryPrimitives.ReadUInt32LittleEndian(payload.Slice(13, 4))
        };
    }

    /// <summary>Encode 5 parameters (20 bytes) for starting firmware-driven Bode Phase Response sweep.</summary>
    public static byte[] EncodeStartBodeSweep(float startFreqHz, float stopFreqHz, float stepFreqHz, uint pulseOnMs, uint restGapMs)
    {
        byte[] bytes = new byte[20];
        BinaryPrimitives.WriteSingleLittleEndian(bytes.AsSpan(0, 4), startFreqHz);
        BinaryPrimitives.WriteSingleLittleEndian(bytes.AsSpan(4, 4), stopFreqHz);
        BinaryPrimitives.WriteSingleLittleEndian(bytes.AsSpan(8, 4), stepFreqHz);
        BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(12, 4), pulseOnMs);
        BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(16, 4), restGapMs);
        return bytes;
    }

    internal const int MinBodeSweepPointPayloadSize = 24;

    /// <summary>Decode a legacy or extended BodeSweepPointPacket from firmware.</summary>
    public static BodeSweepPoint DecodeBodeSweepPoint(ReadOnlySpan<byte> payload)
    {
        if (payload.Length < MinBodeSweepPointPayloadSize)
        {
            return new BodeSweepPoint { State = 0 };
        }

        return new BodeSweepPoint
        {
            State = payload[0],
            Valid = payload[1],
            StepIndex = BinaryPrimitives.ReadUInt16LittleEndian(payload.Slice(2, 2)),
            TotalSteps = BinaryPrimitives.ReadUInt16LittleEndian(payload.Slice(4, 2)),
            SampleCount = BinaryPrimitives.ReadUInt16LittleEndian(payload.Slice(6, 2)),
            TargetFreqHz = ReadFloatLe(payload, 8),
            MeasuredFreqHz = ReadFloatLe(payload, 12),
            PhaseDiffNs = ReadFloatLe(payload, 16),
            PhaseDegrees = ReadFloatLe(payload, 20),
            CurrentMagnitude_mA = payload.Length >= 28 ? ReadFloatLe(payload, 24) : 0f,
            AdaptiveBracketHz = payload.Length >= 33 ? ReadFloatLe(payload, 28) : null,
            AdaptiveStatus = payload.Length >= 33 ? payload[32] : (byte)0,
            RefinementStage = payload.Length >= 52 ? BinaryPrimitives.ReadUInt16LittleEndian(payload.Slice(33, 2)) : null,
            PointRole = payload.Length >= 52 ? payload[35] : (byte)0,
            ReferenceCurrentChangePct = payload.Length >= 52 ? ReadFloatLe(payload, 36) : null,
            ReferencePhaseChangeDeg = payload.Length >= 52 ? ReadFloatLe(payload, 40) : null,
            VariationCurrent_mA = payload.Length >= 52 ? ReadFloatLe(payload, 44) : null,
            AdaptiveCandidateHz = payload.Length >= 52 && float.IsFinite(ReadFloatLe(payload, 48)) ? ReadFloatLe(payload, 48) : null
        };
    }

    /// <summary>Builds an 8-byte command frame to request a raw ADC waveform snapshot.</summary>
    public static byte[] BuildTriggerAdcSnapshotCommand() =>
        BuildPacket(Opcode.TRIGGER_ADC_SNAPSHOT, 0, default);

    /// <summary>Decodes an ADC waveform snapshot packet (channel, sample rate, counts, and calculated voltages).</summary>
    public static AdcSnapshot DecodeAdcSnapshot(ReadOnlySpan<byte> payload, DateTimeOffset? timestamp = null)
    {
        if (payload.Length < 20)
        {
            return new AdcSnapshot { Timestamp = timestamp ?? DateTimeOffset.UtcNow };
        }

        byte channel = payload[0];
        ushort count = BinaryPrimitives.ReadUInt16LittleEndian(payload.Slice(2, 2));
        uint sampleRate = BinaryPrimitives.ReadUInt32LittleEndian(payload.Slice(4, 4));
        float driveFreq = ReadFloatLe(payload, 8);
        float vRef = ReadFloatLe(payload, 12);
        float atten = ReadFloatLe(payload, 16);

        int availableSamples = (payload.Length - 20) / 2;
        int n = Math.Min((int)count, availableSamples);

        var raw = new ushort[n];
        var volts = new float[n];
        var timeUs = new float[n];

        float vMin = float.MaxValue;
        float vMax = float.MinValue;
        double sum = 0;
        float dtUs = 1000000.0f / (sampleRate > 0 ? sampleRate : 750000);

        for (int i = 0; i < n; i++)
        {
            ushort c = BinaryPrimitives.ReadUInt16LittleEndian(payload.Slice(20 + i * 2, 2));
            raw[i] = c;
            float v = c * (3.3f / 4095.0f);
            volts[i] = v;
            timeUs[i] = i * dtUs;
            if (v < vMin) vMin = v;
            if (v > vMax) vMax = v;
            sum += v;
        }

        float vMid = n > 0 ? (float)(sum / n) : vRef;
        float vPeak = n > 0 ? (vMax - vMin) * 0.5f : 0f;
        float vBurdenPk = (atten > 0.001f) ? (vPeak / atten) : vPeak;

        return new AdcSnapshot
        {
            Channel = channel,
            SampleCount = (ushort)n,
            SampleRateHz = sampleRate,
            DriveFreqHz = driveFreq,
            VRefVolts = vRef,
            FrontEndAtten = atten,
            RawSamples = raw,
            VoltageVolts = volts,
            TimeUs = timeUs,
            VPeak = vPeak,
            VMid = vMid,
            VMin = n > 0 ? vMin : 0f,
            VMax = n > 0 ? vMax : 0f,
            VBurdenPk = vBurdenPk,
            Timestamp = timestamp ?? DateTimeOffset.UtcNow
        };
    }
}
