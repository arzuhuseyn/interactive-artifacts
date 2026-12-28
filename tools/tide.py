"""Generate Tide's original abstract motion and filtered noise with FFmpeg."""
from pathlib import Path
from subprocess import run

folder=Path(__file__).resolve().parents[1]/'examples/tide/media'
folder.mkdir(exist_ok=True)
def render(source, name, *options):
    run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','lavfi','-i',source,*options,folder/name],check=True)
render("anoisesrc=color=pink:duration=8:sample_rate=44100:seed=1729,highpass=f=90,lowpass=f=2600,volume='0.14+0.38*pow(sin(PI*t/4),2)':eval=frame,afade=in:d=0.25,afade=out:st=7.6:d=0.4",'surf.wav','-c:a','pcm_s16le')
# Layer phase-shifted bands of varying widths. All temporal terms repeat at eight seconds.
phase='2*PI*T/8'
def band(offset,width,angle):
    y=f'Y/H-{offset}+0.16*sin(5*X/W+{phase}+{angle})+0.09*cos(9*X/W-{phase})+0.1*cos(3*X/W+2*{phase})'
    return f'exp(-pow(({y})/{width},2))'
a,b,c=band(.53,.21,0),band(.55,.039,0),band(.59,.082,1.3)
render(f"nullsrc=s=960x540:r=24:d=8,geq=r='8+21*{a}+87*{b}+224*{c}':g='29+117*{a}+79*{b}+112*{c}':b='48+121*{a}+38*{b}+27*{c}',format=yuv420p",'light.webm','-c:v','libvpx-vp9','-threads','4','-speed','4','-b:v','0','-crf','25','-g','24')
