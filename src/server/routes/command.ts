import express from 'express';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);
const router = express.Router();

const COMMAND_PATH = '/Users/aleemkhan/Documents/';

router.post('/execute-command', async (req, res) => {
  try {
    const { command } = req.body;
    
    if (!command) {
      return res.status(400).json({ error: 'Command is required' });
    }

    // Execute the command in the specified directory
    const { stdout, stderr } = await execAsync(command, {
      cwd: COMMAND_PATH,
    });

    if (stderr) {
      console.error(`Command error: ${stderr}`);
    }

    res.json({ output: stdout || stderr });
  } catch (error) {
    console.error('Error executing command:', error);
    res.status(500).json({ error: 'Failed to execute command' });
  }
});

export default router; 