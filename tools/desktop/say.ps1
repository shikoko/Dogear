# Has Windows say something, and keeps it as a recording, which the program that listens is given in place of a microphone:
#
#   say.ps1 "The door is stuck" door.wav
param([Parameter(Mandatory)][string]$Words, [Parameter(Mandatory)][string]$File)
Add-Type -AssemblyName System.Speech
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voice.SetOutputToWaveFile($File)
$voice.Speak($Words)
$voice.Dispose()
