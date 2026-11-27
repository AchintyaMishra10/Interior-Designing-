from pathlib import Path
import subprocess,shutil,os
folder=Path('dist/tours');scratch=Path('authoring/raw-movies');scratch.mkdir(exist_ok=True)
for path in sorted(folder.glob('*-walk.mp4')):
 src=scratch/path.name
 if not src.exists():shutil.copyfile(path,src)
 curve='0/0 .2/.12 .4/.31 .6/.55 .8/.79 1/1' if 'walnut' in path.name else '0/0 .2/.15 .4/.34 .6/.57 .8/.80 1/1'
 out=scratch/('done-'+path.name)
 subprocess.run(['ffmpeg','-loglevel','error','-y','-threads','2','-i',str(src),'-filter_threads','1','-vf',f"curves=master='{curve}'",'-c:v','libx264','-preset','fast','-crf','19','-threads','2','-pix_fmt','yuv420p','-movflags','+faststart',str(out)],check=True)
 shutil.copyfile(out,path);print('Finished',path.name,flush=True)
